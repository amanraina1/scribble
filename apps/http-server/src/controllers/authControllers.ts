import type { Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { UserSigninSchema, UserSignupSchema } from "@repo/common";
import { prisma as db } from "@repo/db";

export async function signupController(req: Request, res: Response) {
  const inputValidator = UserSignupSchema;
  const validatedInput = inputValidator.safeParse(req.body);

  if (validatedInput.error) {
    res.status(404).json({
      message: "Invalid Inputs",
    });
    return;
  }

  try {
    const saltrounds = parseInt(process.env.SALTROUNDS || "10");
    const hashedPwd = await bcrypt.hash(
      validatedInput.data.password,
      saltrounds
    );

    const userCreated = await db.user.create({
        data: {
            username: validatedInput.data.username,
            password: hashedPwd,
            name: validatedInput.data.name
        }
    });
    
    const user = {
      id: userCreated.id,
      username: userCreated.username,
      name: userCreated.name,
      photo: userCreated.photo,
    };

    const token = jwt.sign(user, process.env.JWT_SECRET || "kjhytfrde45678iuytrfdcfgy6tr");
    res.cookie("jwt", token, { httpOnly: true, maxAge: 30 * 24 * 60 * 60 * 1000 });
    return res.json({ message: "User Signed Up", user, token });
  } catch (e: any) {
    console.log(e);
    // Drizzle wraps Postgres errors, so the actual code is usually in e.cause
    const dbError = e.cause || e;
    // todo
    if (dbError.code === "23505" || e.message?.includes("23505") || dbError.message?.includes("duplicate key value violates unique constraint")) { 
      res.status(409).json({
        message: "Username is already taken. Please choose another one.",
      });
      return;
    }
    res.status(500).json({
      message: "Unable to create your account right now. Please try again.",
    });
  }
}

export async function signinController(req: Request, res: Response) {
  const inputValidator = UserSigninSchema;

  const validatedInput = inputValidator.safeParse(req.body);

  if (validatedInput.error) {
    res.status(404).json({
      message: "Invalid Inputs",
    });
    return;
  }

  try {
    const userFound = await db.user.findFirst({
        where: {
            username: validatedInput.data.username
        }
    })

    if (!userFound) {
      return res.status(404).json({ message: "The username does not exist" });
    }

    const validatedPassword = await bcrypt.compare(validatedInput.data.password, userFound.password);
    if (!validatedPassword) {
      return res.status(404).json({ message: "The password is incorrect" });
    }

    const user = {
      id: userFound.id,
      username: userFound.username,
      name: userFound.name,
      photo: userFound.photo,
    };
    const token = jwt.sign(user, process.env.JWT_SECRET || "kjhytfrde45678iuytrfdcfgy6tr");
    res.cookie("jwt", token, { httpOnly: true, maxAge: 30 * 24 * 60 * 60 * 1000 });
    return res.json({ message: "User Signed In", user: user, token });
  } catch (e) {
    console.log(e.message);
    res.status(500).json({
      message: "Unable to sign you in at the moment. Please try again later.",
    });
  }
}

export async function signoutController(req: Request, res: Response) {
  res.clearCookie("jwt");
  res.json({ message: "User logged out" });
}

export async function infoController(req: Request, res: Response) {
  const userId = req.userId;

  if (!userId) {
    return res.status(401).json({ message: "User Id not found" });
  }

  try {

    const userFound = await db.user.findFirst({
        where: {
            id: userId
        }
    })

    if(!userFound) {
        return res.status(401).json({ message: "No user found with this user id" });
    }

    const user = {
      id: userFound.id,
      username: userFound.username,
      name: userFound.name,
    };

    res.status(200).json({ message: "User info", user });
  } catch (e) {
    console.log(e);
    res.status(500).json({
      message: "Unable to retrieve your profile information. Please refresh.",
    });
  }
}