import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DISCLAIMER =
  "ajinkyans.com is an independent alumni-built archive and is not affiliated with Sainik School Satara or the Sainik Schools Society.";
