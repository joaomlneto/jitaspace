"use client";

import { useState } from "react";
import { Card, Select, Stack, Title } from "@mantine/core";

import { ApplicationForm } from "./ApplicationForm";

/** Signs up one of the user's characters that is not on the waitlist yet. */
export function SignUpCard({
  code,
  characterIds,
  names,
}: Readonly<{
  code: string;
  characterIds: number[];
  names: (characterId: number) => string;
}>) {
  const [picked, setPicked] = useState<string | null>(null);
  const characterId =
    characterIds.find((id) => String(id) === picked) ?? characterIds[0];
  if (characterId === undefined) return null;
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Title order={2} size="h4">
          Sign up
        </Title>
        <Select
          label="Pilot"
          data={characterIds.map((id) => ({
            value: String(id),
            label: names(id),
          }))}
          value={String(characterId)}
          onChange={setPicked}
          allowDeselect={false}
        />
        <ApplicationForm
          key={characterId}
          code={code}
          characterId={characterId}
        />
      </Stack>
    </Card>
  );
}
