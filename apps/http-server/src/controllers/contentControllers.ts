import type { Request, Response } from "express";
import { prisma as db } from "@repo/db"

export async function fetchHomeInfo(req: Request, res: Response) {
  const { title } = req.query;
  const userId = req.userId;

  if (!userId) {
    res.status(401).json({
      message: "User Id not found",
    });
    return;
  }

  try {
    const rooms = await db.room.findMany({
      where: {
        participants: {
          some: {
            userId: userId as string,
          },
        },
        ...(title && {
          title: {
            contains: title as string,
            // Optional: add `mode: "insensitive"` if you want case-insensitive search (like Postgres ILIKE)
          },
        }),
      },
      select: {
        id: true,
        title: true,
        joinCode: true,
        chats: {
          orderBy: { serial: "desc" },
          take: 1,
          select: {
            content: true,
            user: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    // Rename `chats` -> `Chat` to preserve your exact frontend JSON shape
    const roomsWithChat = rooms.map(({ chats, ...room }) => ({
      ...room,
      Chat: chats,
    }));

    res.json({
      rooms: roomsWithChat,
    });
  } catch (e) {
    console.log(e);
    res.status(401).json({
      message: "Could not fetch rooms",
    });
  }
}

export async function fetchAllChatMessages(req: Request, res: Response) {
  const userId = req.userId;
  if (!userId) {
    res.status(401).json({
      message: "User Id not found",
    });
    return;
  }

  const { roomId } = req.params;
  const { lastSrNo } = req.query;

  try {
    // 1. Verify user is in room using the composite primary key on RoomParticipant
    const participant = await db.roomParticipant.findUnique({
      where: {
        roomId_userId: {
          roomId: String(roomId),
          userId,
        },
      },
      select: { roomId: true },
    });

    if (!participant) {
      res.status(401).json({
        message: "User not part of the room",
      });
      return;
    }

    // 2. Fetch paginated chat messages
    const messages = await db.chat.findMany({
      where: {
        roomId: String(roomId),
        ...(lastSrNo !== undefined && {
          serial: {
            lt: parseInt(lastSrNo as string, 10),
          },
        }),
      },
      select: {
        id: true,
        content: true,
        serial: true, // Note: named `serial` in your Prisma schema (or alias below if frontend expects `serialNumber`)
        createdAt: true,
        userId: true,
        roomId: true,
        user: {
          select: {
            username: true,
          },
        },
      },
      orderBy: {
        serial: "desc",
      },
      take: 25,
    });

    // Optional: Map `serial` to `serialNumber` if your frontend still expects `serialNumber`
    const formattedMessages = messages.reverse().map(({ serial, ...msg }) => ({
      ...msg,
      serialNumber: serial,
    }));

    res.json({
      messages: formattedMessages,
    });
  } catch (e) {
    console.log(e);
    res.status(401).json({
      message: "Could not fetch messages",
    });
  }
}

export async function fetchAllDraws(req: Request, res: Response) {
  const userId = req.userId;
  if (!userId) {
    res.status(401).json({
      message: "User Id not found",
    });
    return;
  }

  const { roomId } = req.params;

  try {

    const draws = await db.draw.findMany({
        where: {
            roomId: String(roomId),
        },
    });

    res.json({ draws });
  } catch (e) {
    console.log(e);
    res.status(401).json({
      message: "Could not fetch draws",
    });
  }
}