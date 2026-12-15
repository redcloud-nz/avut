/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/**
 * Fields shared by the public forms under `/forms` (I3 audit, jacket): big tap targets for
 * phones, with the error shown under the field.
 */

type ChoiceChipsProps = {
    label: string;
    options: { value: string; label: string }[];
    error?: string;
} & (
    | { multiple?: false; value: string; onChange: (value: string) => void }
    | { multiple: true; value: string[]; onChange: (value: string[]) => void }
);

/**
 * A row of chips, e.g. Yes/No or a template's variants. Single choice by default; `multiple`
 * lets any number be on at once.
 */
export function ChoiceChips({ label, options, error, ...choice }: ChoiceChipsProps) {
    const errorId = useId();
    const groupProps = {
        variant: "outline",
        "aria-label": label,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? errorId : undefined,
        className: cn("flex-wrap", error && "rounded-lg ring-2 ring-destructive/60"),
    } as const;
    const items = options.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value} className="px-3">
            {option.label}
        </ToggleGroupItem>
    ));
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{label}</span>
            {choice.multiple ? (
                <ToggleGroup
                    type="multiple"
                    value={choice.value}
                    onValueChange={choice.onChange}
                    {...groupProps}
                >
                    {items}
                </ToggleGroup>
            ) : (
                <ToggleGroup
                    type="single"
                    value={choice.value}
                    onValueChange={choice.onChange}
                    {...groupProps}
                >
                    {items}
                </ToggleGroup>
            )}
            {error && (
                <span id={errorId} className="text-sm text-destructive-foreground">
                    {error}
                </span>
            )}
        </div>
    );
}

/** A labelled one-line text input. */
export function TextField({
    id,
    label,
    value,
    onChange,
    placeholder,
    error,
    className,
    maxLength,
    autoFocus,
}: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    error?: string;
    className?: string;
    /** Match the server's limit, so a long answer is stopped here rather than refused. */
    maxLength?: number;
    /** Focus it on mount: for a field a button has just revealed. */
    autoFocus?: boolean;
}) {
    return (
        <div className="flex flex-col gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Input
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                aria-invalid={error ? true : undefined}
                className={className}
                maxLength={maxLength}
                autoFocus={autoFocus}
            />
            {error && <span className="text-sm text-destructive-foreground">{error}</span>}
        </div>
    );
}
