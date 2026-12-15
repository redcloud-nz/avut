/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import {
    Body,
    Button,
    Container,
    Head,
    Heading,
    Hr,
    Html,
    Link,
    pixelBasedPreset,
    Preview,
    Section,
    Tailwind,
    Text,
} from "@react-email/components";

import { PoweredByAvut } from "./powered-by-avut";

export interface TeamAccessGrantedEmailProps {
    organization: { name: string };
    team: { name: string };
    /** The recipient's name. */
    recipientName: string;
    /** The recipient's email address, for the footer. */
    recipientEmail: string;
    /** Who granted the access. */
    grantedBy: { name: string; email: string };
    /** `${baseUrl}/teams/<team slug>`, or the user's own space when the team has no slug. */
    teamUrl: string;
}

const SAMPLE_PROPS = {
    organization: { name: "Test Organization" },
    team: { name: "Response Team" },
    recipientName: "Jan Kowalski",
    recipientEmail: "jan.kowalski@example.com",
    grantedBy: { name: "Alice Johnson", email: "alice.johnson@example.com" },
    teamUrl: "http://localhost:3000/teams/response-team",
} satisfies TeamAccessGrantedEmailProps;

/** The access email's subject line, e.g. "You now have access to Response Team on AVUT". */
export function teamAccessGrantedSubject(team: { name: string }): string {
    return `You now have access to ${team.name} on AVUT`;
}

/**
 * Email telling an existing member of an organization that a team admin has given them access to
 * one of its teams — what a team invitation to someone already in the organization sends instead
 * of an invitation. Sent from `NoReplyEmailAddress` with the org's Reply-To.
 */
export default function TeamAccessGrantedEmail({
    organization = SAMPLE_PROPS.organization,
    team = SAMPLE_PROPS.team,
    recipientName = SAMPLE_PROPS.recipientName,
    recipientEmail = SAMPLE_PROPS.recipientEmail,
    grantedBy = SAMPLE_PROPS.grantedBy,
    teamUrl = SAMPLE_PROPS.teamUrl,
}: TeamAccessGrantedEmailProps) {
    return (
        <Html lang="en">
            <Tailwind config={{ presets: [pixelBasedPreset] }}>
                <Head />
                <Body className="mx-auto my-auto bg-white px-2 font-sans">
                    <Preview>You now have access to {team.name} on AVUT</Preview>
                    <Container className="mx-auto my-10 max-w-[465px] rounded border border-[#eaeaea] border-solid p-5">
                        <Heading className="mx-0 mt-8 mb-[30px] p-0 text-center font-normal text-[24px] text-black">
                            Welcome to {team.name}
                        </Heading>

                        <Text className="text-[14px] text-black leading-6">
                            Hi {recipientName},
                        </Text>
                        <Text className="text-[14px] text-black leading-6">
                            {grantedBy.name} ({grantedBy.email}) has given you access to {team.name}{" "}
                            in {organization.name} on AVUT. You&apos;ll find it in the scope
                            switcher next time you sign in.
                        </Text>

                        <Section className="mt-8 mb-8 text-center">
                            <Button
                                className="rounded bg-[#553423] px-5 py-3 text-center font-semibold text-[12px] text-white no-underline"
                                href={teamUrl}
                            >
                                Open {team.name}
                            </Button>
                        </Section>

                        <Text className="text-[14px] text-black leading-6">
                            If the button doesn&apos;t work, copy this link into your browser:{" "}
                            <Link href={teamUrl} className="text-blue-600 no-underline">
                                {teamUrl}
                            </Link>
                        </Text>

                        <Hr className="mx-0 my-[26px] w-full border border-[#eaeaea] border-solid" />
                        <Text className="text-[#666666] text-[12px] leading-6">
                            This email was sent to {recipientEmail} because you&apos;re a member of{" "}
                            {organization.name} on AVUT. If you didn&apos;t expect it, please let{" "}
                            {grantedBy.name} know.
                        </Text>
                        <PoweredByAvut />
                    </Container>
                </Body>
            </Tailwind>
        </Html>
    );
}
