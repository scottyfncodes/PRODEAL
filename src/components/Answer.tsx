"use client";

import { answer, takeBack } from "@/app/actions/gear";
import { ActionForm } from "./forms";

export const Answer = ({ number, total, label }: { number: number; total: number; label: string }) => (
  <ActionForm action={answer.bind(null, number, total)} submit={`Yes, at ${label}`} footer={<button className="text-btn" name="answer" value="no">No, thank you</button>} />
);
export const TakeBack = ({ number }: { number: number }) => (
  <ActionForm action={takeBack.bind(null, number)} submit="Take this request back" buttonClass="text-btn" confirm="Take this request back? You can always ask again." />
);
