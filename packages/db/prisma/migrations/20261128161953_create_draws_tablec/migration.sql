-- CreateEnum
CREATE TYPE "Shape" AS ENUM ('rectangle', 'diamond', 'circle', 'line', 'arrow', 'text', 'freeHand');

-- CreateTable
CREATE TABLE "draw" (
    "id" TEXT NOT NULL,
    "shape" "Shape" NOT NULL,
    "strokeStyle" TEXT NOT NULL,
    "fillStyle" TEXT NOT NULL,
    "lineWidth" DOUBLE PRECISION NOT NULL,
    "font" TEXT,
    "fontSize" TEXT,
    "startX" DOUBLE PRECISION,
    "startY" DOUBLE PRECISION,
    "endX" DOUBLE PRECISION,
    "endY" DOUBLE PRECISION,
    "text" TEXT,
    "points" JSONB,
    "roomId" TEXT NOT NULL,

    CONSTRAINT "draw_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "draw" ADD CONSTRAINT "draw_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "room"("id") ON DELETE CASCADE ON UPDATE CASCADE;
