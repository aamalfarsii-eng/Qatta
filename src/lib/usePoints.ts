"use client";
import { useSyncExternalStore } from "react";
import { currentPoints, subscribePoints, type Points } from "./points";

export const usePoints = (): Points | null => useSyncExternalStore(subscribePoints, currentPoints, () => null);
