"use client";

import { useSyncExternalStore } from "react";
import { deviceConnection } from "@/lib/connection";

const watch = (changed: () => void) => deviceConnection().watch(changed);
const isOffline = () => deviceConnection().now().offline;
// The server only draws for a phone that has just reached it.
const onServer = () => false;

/** Whether the phone has no connection, followed as it changes. */
export const useOffline = (): boolean => useSyncExternalStore(watch, isOffline, onServer);
