/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { authClient } from "@/client/auth-client";
import { sessionQueryOptions, signInMutationOptions } from "@/client/auth-queries";
import { SocialProviderId, SocialProviders } from "@/components/auth/social-providers";
import { Button, MutationButton } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldSeparator,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { authUrl, postSignInUrl, SIGN_UP_PATH } from "@/lib/auth-redirect";
import { trpc } from "@/trpc/client";

/**
 * Card for a user to sign in to the application.
 *
 * @param email Optional email to pre-fill in the form.
 * @param redirectTo Optional path to return to once signed in.
 */
export function SignIn_Card({ email, redirectTo }: { email?: string; redirectTo?: string }) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="font-display text-2xl">Sign in to AVUT</CardTitle>
            </CardHeader>
            <CardContent>
                <FieldGroup>
                    <EmailPasswordSignIn_Form email={email} redirectTo={redirectTo} />
                    <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">
                        Or continue with
                    </FieldSeparator>
                    <SocialSignInButtons_Field redirectTo={redirectTo} />
                    <FieldDescription className="text-center">
                        Don&apos;t have an account?{" "}
                        <Link href={authUrl(SIGN_UP_PATH, { email, returnTo: redirectTo })}>
                            Sign Up
                        </Link>
                    </FieldDescription>
                </FieldGroup>
            </CardContent>
        </Card>
    );
}

/**
 * Sign in form using email and password.
 *
 * @param email Optional email to pre-fill in the form.
 * @param redirectTo Optional path to return to once signed in.
 */
function EmailPasswordSignIn_Form({ email, redirectTo }: { email?: string; redirectTo?: string }) {
    const router = useRouter();
    const queryClient = useQueryClient();

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(
            z.object({
                email: z.email("Invalid email address"),
                password: z.string(),
                rememberMe: z.boolean(),
            }),
        ),
        defaultValues: {
            email: email || "",
            password: "",
            rememberMe: true,
        },
    });

    const mutation = useMutation({
        ...signInMutationOptions(),
        onSuccess(data, variables) {
            if (data.user.emailVerified) {
                // The session cookie changed: drop the copies cached signed out (or as someone
                // else), so the authenticated tree starts them on the server's new session. The
                // provider's own mount-time removal doesn't run when that tree is restored from
                // `<Activity>` rather than remounted.
                queryClient.removeQueries({
                    queryKey: sessionQueryOptions().queryKey,
                    exact: true,
                });
                queryClient.removeQueries({
                    queryKey: trpc.settings.getUserSettings.queryOptions().queryKey,
                    exact: true,
                });
                router.push(postSignInUrl(redirectTo));
            } else {
                form.reset();
                router.push(`/auth/verify-email/${encodeURIComponent(variables.email)}`);
            }
        },
    });

    return (
        <form id={formId} onSubmit={form.handleSubmit((data) => mutation.mutate(data))}>
            <FieldGroup>
                <Controller
                    name="email"
                    control={form.control}
                    render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                            <FieldLabel htmlFor={`${formId}-email`}>Email Address</FieldLabel>
                            <Input
                                id={`${formId}-email`}
                                type="email"
                                placeholder="you@example.com"
                                aria-invalid={fieldState.invalid}
                                {...field}
                            />
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                        </Field>
                    )}
                />
                <Controller
                    name="password"
                    control={form.control}
                    render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                            <div className="flex items-center">
                                <FieldLabel htmlFor={`${formId}-password`}>Password</FieldLabel>
                                <Link
                                    href="/auth/forgot-password"
                                    className="ml-auto inline-block text-sm underline-offset-4 hover:underline"
                                >
                                    Forgot password?
                                </Link>
                            </div>

                            <PasswordInput
                                id={`${formId}-password`}
                                autoComplete="current-password"
                                placeholder="Your password"
                                aria-invalid={fieldState.invalid}
                                {...field}
                            />
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                        </Field>
                    )}
                />
                <Controller
                    name="rememberMe"
                    control={form.control}
                    render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid} orientation="horizontal">
                            <Checkbox
                                id={`${formId}-rememberMe`}
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                aria-invalid={fieldState.invalid}
                            />
                            <FieldLabel htmlFor={`${formId}-rememberMe`}>Remember me</FieldLabel>
                            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                        </Field>
                    )}
                />
                <Field>
                    <MutationButton
                        type="submit"
                        form={formId}
                        status={mutation.status}
                        text={{
                            idle: "Sign In",
                            pending: "Signing in...",
                            success: "Signing in...",
                        }}
                    />
                </Field>
                {mutation.isError && <FieldError errors={[mutation.error]} />}
            </FieldGroup>
        </form>
    );
}

/**
 * Social sign-In buttons field
 *
 * @param redirectTo Optional path to return to once signed in.
 * @param loginHint Optional address sent as the OIDC `login_hint`. Google preselects the matching
 *   account; GitHub ignores it.
 */
export function SocialSignInButtons_Field({
    redirectTo,
    loginHint,
}: { redirectTo?: string; loginHint?: string } = {}) {
    async function handleSignIn(provider: SocialProviderId) {
        try {
            const { error } = await authClient.signIn.social({
                provider,
                callbackURL: postSignInUrl(redirectTo),
                loginHint,
            });

            if (error) {
                console.log("Social sign-in error", error);
                toast.error(`Social sign-in error: ${error.message}`);
            }
        } catch (error) {
            console.log("Social sign-in error", error);
            toast.error("An error occured during social sign-in. Please try again.");
        }
    }

    return (
        <Field className="grid grid-cols-2 gap-4">
            {SocialProviders.map(({ id, name, Icon }) => (
                <Button key={id} variant="outline" type="button" onClick={() => handleSignIn(id)}>
                    <Icon />
                    <span className="sr-only">Sign in with {name}</span>
                </Button>
            ))}
        </Field>
    );
}
