import { WebSocket, WebSocketServer } from "ws";
import { prisma as db } from "@repo/db";
import jwt, { JwtPayload } from "jsonwebtoken";
import { WebSocketMessageSchema } from "@repo/common";
import { config } from "dotenv";
import path from "path";
config({ path: path.resolve(__dirname, "../.env") });

interface WSConnection {
  userId: string;
  socket: WebSocket;
  verified: boolean;
}

const wss = new WebSocketServer({ port: Number(process.env.PORT) });

const activeRooms = new Map<string, WSConnection[]>();
const userVerificationStatus = new Map<
  WebSocket,
  { verified: boolean; userId?: string }
>();

wss.on("connection", async (socket: WebSocket, req: Request) => {
  const searchParams = new URLSearchParams(req.url.split("?")[1]);
  const token = searchParams.get("token");

  userVerificationStatus.set(socket, { verified: false });

  socket.on("message", async (data) => {
    const dataString = data.toString();
    if (dataString === "ping") {
      console.log(`[WS Server] Heartbeat 'ping' received from User: ${userVerificationStatus.get(socket)?.userId || 'unverified'}`);
      socket.send("pong");
      return;
    }

    const userStatus = userVerificationStatus.get(socket);

    if (!userStatus?.verified) {
      socket.send(
        JSON.stringify({
          type: "error_message",
          content: "User not verified",
        })
      );
      return;
    }

    const recievedData = JSON.parse(data as unknown as string);
    const validMessage = WebSocketMessageSchema.safeParse(recievedData);

    if (!validMessage.success) {
      console.log("Invalid message type : ", recievedData);
      socket.send(
        JSON.stringify({
          type: "error_message",
          content: "Invalid Message Schema/Format",
        })
      );
      return;
    }

    switch (validMessage.data.type) {
      case "connect_room":
        activeRooms.set(validMessage.data.roomId!, [
          ...(activeRooms.get(validMessage.data.roomId!) || []),
          { userId: validMessage.data.userId!, socket, verified: true },
        ]);
        console.log("[connected.......]")
        const connections = activeRooms.get(validMessage.data.roomId)!;
        for(const connection of connections) {
          connection.socket.send(JSON.stringify({
            type: "new_joinee",
            content: {
              userId: userVerificationStatus.get(socket)?.userId,
              message: `Someone has joined`
            }
          }))
        }
        break;
      case "disconnect_room":
        for (const [roomId, connections] of activeRooms.entries()) {
          const isMember = connections.some((conn) => conn.socket === socket);
          if (isMember) {
            connections.forEach((member) => {
              if (member.socket !== socket) {
                member.socket.send(
                  JSON.stringify({
                    type: "disconnect_room",
                    userId: validMessage.data.userId!,
                    roomId: roomId,
                  })
                );
              }
            });
          }

          const updatedConnections = connections.filter(
            (conn) => conn.socket !== socket
          );
          if (updatedConnections.length === 0) {
            activeRooms.delete(roomId);
          } else {
            activeRooms.set(roomId, updatedConnections);
          }
        }
        break;
      case "chat_message": {
        const socketList = activeRooms.get(validMessage.data.roomId!);

        if (
          !socketList?.some(
            (conn) =>
              conn.userId === validMessage.data.userId && conn.socket === socket
          )
        ) {
          socket.send(
            JSON.stringify({
              type: "error_message",
              content: "Not connected to the room",
            })
          );
          return;
        }
        try {

            const createdChat = await db.chat.create({
                data: {
                    userId: validMessage.data.userId!,
                    roomId: validMessage.data.roomId!,
                    content: validMessage.data.content!,
                },
                select: {
                    id: true,
                    content: true,
                    serial: true, // Named `serial` in your Prisma schema
                    createdAt: true,
                    userId: true,
                    roomId: true,
                },
            });

            // Map `serial` to `serialNumber` if your WebSocket/frontend payload expects `serialNumber`
            const addChat = {
                ...createdChat,
                serialNumber: createdChat.serial,
            };

            if (!addChat) throw new Error("Failed to insert chat message");

            const user = await db.user.findUnique({
                where: {
                    id: addChat.userId,
                },
                select: {
                    username: true,
                },
            });
            
            const chatWithUser = {
                ...addChat,
                user: {
                    username: user?.username
                }
            };
          socketList?.forEach((member) => {
            member.socket.send(
              JSON.stringify({
                type: "chat_message",
                userId: validMessage.data.userId!,
                roomId: validMessage.data.roomId!,
                content: JSON.stringify(chatWithUser),
              })
            );
          });
        } catch (e) {
          console.log(e);
          socket.send(
            JSON.stringify({
              type: "error_message",
              content: "Error adding chat message",
            })
          );
        }

        break;
      }
      case "draw": {
        const socketList = activeRooms.get(validMessage.data.roomId!);

        if (
          !socketList?.some(
            (conn) =>
              conn.userId === validMessage.data.userId && conn.socket === socket
          )
        ) {
          socket.send(
            JSON.stringify({
              type: "error_message",
              content: "Not connected to the room",
            })
          );
          return;
        }

        const drawData = JSON.parse(validMessage.data.content!);

        try {
          let draw;
          switch (drawData.type) {
            case "create":
              draw = drawData.modifiedDraw;

              await db.draw.create({
                data: {
                  id: draw.id,
                  shape: draw.shape,
                  strokeStyle: draw.strokeStyle,
                  fillStyle: draw.fillStyle,
                  lineWidth: draw.lineWidth,
                  font: draw.font,
                  fontSize: draw.fontSize,
                  startX: draw.startX,
                  startY: draw.startY,
                  endX: draw.endX,
                  endY: draw.endY,
                  text: draw.text,
                  points: draw.points,
                  roomId: validMessage.data.roomId!,
                }
              })
              break;
            case "move":
            case "edit":
            case "resize":
              draw = drawData.modifiedDraw;
              await db.draw.update({
                where: {
                    id: draw.id
                },
                data: {
                  startX: draw.startX,
                  startY: draw.startY,
                  endX: draw.endX,
                  endY: draw.endY,
                  text: draw.text,
                  points: draw.points,
                  shape: draw.shape,
                  strokeStyle: draw.strokeStyle,
                  fillStyle: draw.fillStyle,
                  lineWidth: draw.lineWidth,
                  font: draw.font,
                  fontSize: draw.fontSize,
                }
              })
              break;
            case "erase":
              draw = drawData.originalDraw;
              await db.draw.delete({
                where: {
                    id: draw.id
                }
              })
              break;
          }

          socketList?.forEach((member) => {
            member.socket.send(
              JSON.stringify({
                type: "draw",
                userId: validMessage.data.userId!,
                roomId: validMessage.data.roomId!,
                content: validMessage.data.content!,
              })
            );
          });
        } catch (e) {
          console.log(e);
          socket.send(
            JSON.stringify({
              type: "error_message",
              content: "Error adding draw",
            })
          );
        }
        break;
      }
      case "cursor": {
        const socketList = activeRooms.get(validMessage.data.roomId!);

        if (
          !socketList?.some(
            (conn) =>
              conn.userId === validMessage.data.userId && conn.socket === socket
          )
        ) {
          socket.send(
            JSON.stringify({
              type: "error_message",
              content: "Not connected to the room",
            })
          );
          return;
        }

        // Broadcast cursor position purely to other users in the room
        socketList?.forEach((member) => {
          if (member.socket !== socket) {
            member.socket.send(
              JSON.stringify({
                type: "cursor",
                userId: validMessage.data.userId!,
                roomId: validMessage.data.roomId!,
                content: validMessage.data.content!,
              })
            );
          }
        });
        break;
      }
    }
  });

  socket.on("close", () => {
    const status = userVerificationStatus.get(socket);
    console.log(`[WS Server] Connection closed for User: ${status?.userId || 'unverified'}`);
    userVerificationStatus.delete(socket);
    for (const [roomId, connections] of activeRooms.entries()) {
      const isMember = connections.some((conn) => conn.socket === socket);
      if (isMember && status?.userId) {
        connections.forEach((member) => {
          if (member.socket !== socket) {
            member.socket.send(
              JSON.stringify({
                type: "disconnect_room",
                userId: status.userId,
                roomId: roomId,
              })
            );
          }
        });
      }

      const updatedConnections = connections.filter(
        (conn) => conn.socket !== socket
      );
      if (updatedConnections.length === 0) {
        activeRooms.delete(roomId);
      } else {
        activeRooms.set(roomId, updatedConnections);
      }
    }
  });

  if (!token) {
    console.log("Token not found");
    socket.send(
      JSON.stringify({
        type: "error_message",
        content: "Token not found",
      })
    );
    socket.close();
    return;
  }

  try {
    const verified = jwt.verify(
      token,
      process.env.JWT_SECRET || "kjhytfrde45678iuytrfdcfgy6tr"
    ) as JwtPayload;

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(verified.id)) {
      console.log("Invalid User ID format");
      socket.send(
        JSON.stringify({
          type: "error_message",
          content: "Corrupted authentication token. Please sign in again.",
        })
      );
      socket.close();
      return;
    }

    const userFound = await db.user.findUnique({
        where: {
            id: verified.id,
        },
    });

    if (!userFound) {
      console.log("User does not exist");
      socket.send(
        JSON.stringify({
          type: "error_message",
          content: "Your account could not be completely verified. Please sign in again.",
        })
      );
      socket.close();
      return;
    }

    userVerificationStatus.set(socket, { verified: true, userId: verified.id });
    console.log(`[WS Server] Connection verified and ready for User: ${verified.id}`);
    socket.send(
      JSON.stringify({
        type: "connection_ready",
        userId: verified.id,
      })
    );
  } catch (e) {
    console.log("Error verifying user token:", e);
    socket.send(
      JSON.stringify({
        type: "error_message",
        content: "Session expired or invalid. Please sign in again.",
      })
    );
    socket.close();
    return;
  }
});