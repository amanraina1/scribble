import type { Request, Response } from "express";
import { random } from "../utils";
import { JoinRoomSchema } from "@repo/common";
import { prisma as db } from "@repo/db";

export async function createRoomController(req: Request, res: Response) {
  try {
    const userId = req.userId;
    const joinCode = random(6);

    if (!userId) {
      return res.status(401).json({ message: "User Id not found" });
    }

    // Use transaction for atomic creation
    const room = await db.$transaction(async (tx) => {

        const insertedRoom = await tx.room.create({
            data: {
                title: req.body.title,
                joinCode,
                adminId: userId,
            }
        });

        await tx.roomParticipant.create({
            data: {
                roomId: insertedRoom.id,
                userId
            }
        });

        return insertedRoom;
    }, {
        maxWait: 10000,
        timeout: 15000
    });

    res.status(201).json({ message: "Room created successfully", room });
  } catch (e) {
    res.status(500).json({ message: "Error creating room" });
  }
}

export async function joinRoomController(req: Request, res: Response) {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ message: "User Id not found" });
  }

  const validInputs = JoinRoomSchema.safeParse(req.body);
  if (!validInputs.success) {
    return res.status(411).json({ message: "Invalid Input" });
  }

  try {
    const joinCode = validInputs.data.joinCode;

    // First find the room by join code
    const room = await db.room.findUnique({
        where: {
            joinCode 
        }
    })

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    // const existingParticipation = await db.select()
    //     .from(roomParticipantsTable)
    //     .where(and(
    //         eq(roomParticipantsTable.roomId, room.id),
    //         eq(roomParticipantsTable.userId, userId)
    //     ));

    const existingParticipation = await db.roomParticipant.findMany({
        where: {
            roomId: room.id,
            userId
        }
    })
        
    if (existingParticipation.length > 0) {
        return res.json({ message: "Room Joined Successfully", room });
    }

    // Insert into participants
    try {
        await db.roomParticipant.create({
            data: {
                roomId: room.id,
                userId
            }
        })
    } catch (e: any) {
        // todo
        // If unique constraint violation (already joined), handle gracefully or ignore
        if (e.code === '23505') {
            console.log("User already in room");
        } else {
            throw e;
        }
    }

    return res.json({ message: "Room Joined Successfully", room });
  } catch (e) {
    console.log(e);
    res.status(400).json({
      message: "Faced error joining room, please try again",
    });
    return;
  }
}

export async function fetchAllRoomsController(req: Request, res: Response) {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ message: "User Id not found" });
  }

  try {
    // 1. Fetch all rooms where userId is a participant, including nested relations
    const userRooms = await db.room.findMany({
      where: {
        participants: {
          some: { userId },
        },
      },
      select: {
        id: true,
        title: true,
        joinCode: true,
        createdAt: true,
        adminId: true,
        admin: {
          select: {
            username: true,
          },
        },
        chats: {
          orderBy: { serial: "desc" },
          take: 1,
          select: {
            content: true,
            createdAt: true,
            user: {
              select: {
                username: true,
              },
            },
          },
        },
        draws: {
          take: 10,
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // 2. Map relation keys to match your exact original response shape (Chat, Draw)
    // and sort rooms by latest chat activity (falling back to room createdAt)
    const sortedRooms = userRooms
      .map(({ chats, draws, ...room }) => ({
        ...room,
        Chat: chats,
        Draw: draws,
      }))
      .sort((a, b) => {
        const aLatestChat = a.Chat[0]?.createdAt || a.createdAt || new Date(0);
        const bLatestChat = b.Chat[0]?.createdAt || b.createdAt || new Date(0);
        return new Date(bLatestChat).getTime() - new Date(aLatestChat).getTime();
      });

    res.json({
      message: "Rooms fetched successfully",
      rooms: sortedRooms,
    });
  } catch (e) {
    console.log(e);
    res.status(500).json({
      message: "Error fetching rooms",
    });
  }
}

export async function fetchRoomByIdController(req: Request, res: Response) {
  const userId = req.userId;
  const roomId = req.params.roomId?.toString();

  if (!userId) {
    res.status(401).json({ message: "User Id not found" });
    return;
  }

  if (!roomId) {
    res.status(400).json({ message: "Room Id required" });
    return;
  }

  try {

    const room = await db.room.findFirst({
        where: {
            id: roomId
        }
    })

    if (!room) {
      res.status(404).json({ message: "Room not found" });
      return;
    }

    res.json({ message: "Room fetched successfully", room });
  } catch (e) {
    console.log(e);
    res.status(500).json({ message: "Error fetching room" });
  }
}