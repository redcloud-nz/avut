/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { useQuery } from "@tanstack/react-query";

import { ClientOnly } from "@/components/client-only";
import { NotificationsIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
    Notification,
    NotificationContent,
    NotificationDate,
    NotificationDescription,
    NotificationHeader,
    Notifications,
    NotificationsEmpty,
    NotificationTitle,
    UnreadIndicator,
} from "@/components/ui/notification";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { trpc } from "@/trpc/client";

/**
 * The navbar's notifications button and popover.
 *
 * The button reads no data, so it renders in the static frame and never shifts the navbar. Only
 * the parts that depend on the notifications wait for them, in the browser: the unread dot
 * (`ClientOnly`) and the list, which mounts only when the popover opens.
 */
export function NotificationsMenu() {
    const [open, setOpen] = useState(false);

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="relative size-8">
                    <NotificationsIcon className="size-4" />
                    <span className="sr-only">Notifications</span>
                    <ClientOnly>
                        <UnreadDot />
                    </ClientOnly>
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="rounded-md w-120 p-0">
                <div className="flex items-center justify-between border-b px-4 py-3">
                    <h3 className="text-sm font-semibold">Notifications</h3>
                </div>
                <NotificationsList onNavigate={() => setOpen(false)} />
            </PopoverContent>
        </Popover>
    );
}

/** The dot on the bell when there are unread notifications, and its count for screen readers. */
function UnreadDot() {
    const { data } = useQuery(trpc.notifications.getUserNotifications.queryOptions());
    const unreadCount = data?.length ?? 0;
    if (unreadCount === 0) return null;

    return (
        <>
            <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-primary" />
            <span className="sr-only"> ({unreadCount} unread)</span>
        </>
    );
}

/** The popover's list. Mounted only while the popover is open. */
function NotificationsList({ onNavigate }: { onNavigate: () => void }) {
    const { data, isLoading } = useQuery(trpc.notifications.getUserNotifications.queryOptions());
    const notifications = data ?? [];

    return (
        <Notifications className="max-h-[400px] overflow-y-auto">
            {isLoading ? (
                <div className="flex items-center justify-center py-12">
                    <p className="text-sm text-muted-foreground">Loading...</p>
                </div>
            ) : notifications.length === 0 ? (
                <NotificationsEmpty />
            ) : (
                notifications.map((notification) => (
                    <Link
                        key={notification.id}
                        href={notification.path as Route}
                        className="block hover:bg-accent transition-colors"
                        onClick={onNavigate}
                    >
                        <Notification asChild>
                            <div>
                                <NotificationHeader>
                                    <div className="flex items-center gap-2">
                                        <UnreadIndicator />
                                        <NotificationTitle>{notification.title}</NotificationTitle>
                                    </div>
                                </NotificationHeader>
                                <NotificationContent>
                                    <NotificationDescription>
                                        {notification.description}
                                    </NotificationDescription>
                                    <NotificationDate date={new Date(notification.date)} />
                                </NotificationContent>
                            </div>
                        </Notification>
                    </Link>
                ))
            )}
        </Notifications>
    );
}
