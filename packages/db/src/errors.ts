import { Prisma } from "./generated/prisma/client";

const UNIQUE_VIOLATION = "P2002";
const RECORD_NOT_FOUND = "P2025";

export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION;
}

export function isRecordNotFound(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === RECORD_NOT_FOUND;
}
