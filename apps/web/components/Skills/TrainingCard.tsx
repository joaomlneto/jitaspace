"use client";

import {
  Box,
  Group,
  Paper,
  Progress,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";

import { TrainingQueueIcon } from "@jitaspace/eve-icons";
import { skillLevelRomanNumeral } from "@jitaspace/utils";

import type { QueueEntry, TrainingQueue } from "./skills";
import { TypeAnchor } from "~/components/Anchor";
import {
  formatCountOf,
  formatDateTime,
  formatPercent,
  formatRelative,
} from "~/lib/format";

/** A queue that ends within a day is worth pointing out. */
const ENDING_SOON_MS = 24 * 60 * 60 * 1000;

const eveTime = (time: number) =>
  `${formatDateTime(new Date(time).toISOString())} EVE time`;

export interface TrainingCardProps {
  queue: TrainingQueue;
  skillName: (typeId: number) => string;
  now: number;
  /** The queue could not be loaded, so nothing is known about it. */
  isUnavailable?: boolean;
}

function TrainingNow({
  entry,
  name,
  now,
}: Readonly<{ entry: QueueEntry; name: string; now: number }>) {
  return (
    <>
      <Text fw={600} c="bright">
        <TypeAnchor typeId={entry.typeId} inherit>
          {name} {skillLevelRomanNumeral(entry.level)}
        </TypeAnchor>
      </Text>
      {entry.finish !== undefined && (
        <Text size="sm" c="dimmed">
          Finishes {formatRelative(entry.finish, now)} ({eveTime(entry.finish)})
        </Text>
      )}
    </>
  );
}

function Headline({
  queue,
  skillName,
  now,
  isUnavailable = false,
}: Readonly<TrainingCardProps>) {
  if (queue.training) {
    return (
      <TrainingNow
        entry={queue.training}
        name={skillName(queue.training.typeId)}
        now={now}
      />
    );
  }
  let title = "No skill in training";
  let hint = "Add skills to the training queue in the game.";
  if (isUnavailable) {
    title = "Training queue unavailable";
    hint = "EVE's servers did not return it.";
  } else if (queue.isPaused) {
    title = "Training is paused";
    hint = "Start the queue in the game to go on.";
  }
  return (
    <>
      <Text fw={600} c="bright">
        {title}
      </Text>
      <Text size="sm" c="dimmed">
        {hint}
      </Text>
    </>
  );
}

/** The card with a skill in training, drawn as placeholders of its height. */
export function TrainingCardSkeleton() {
  return (
    <Paper withBorder radius="md" p="md" aria-hidden>
      <Stack gap="sm">
        <Group justify="space-between" gap="md">
          <Group gap="sm" wrap="nowrap" style={{ flex: "1 1 260px" }}>
            <TrainingQueueIcon size={32} alt="" />
            <Box>
              <Skeleton>
                <Text fw={600}>Loading the skill</Text>
              </Skeleton>
              <Skeleton>
                <Text size="sm">Loading when it finishes</Text>
              </Skeleton>
            </Box>
          </Group>
          <Box>
            <Skeleton>
              <Text size="sm">Loading the queue</Text>
            </Skeleton>
            <Skeleton>
              <Text size="sm">Loading its end</Text>
            </Skeleton>
          </Box>
        </Group>
        <Skeleton>
          <Text size="sm">Loading</Text>
        </Skeleton>
      </Stack>
    </Paper>
  );
}

/** What trains now, how far along it is, and how long the queue lasts. */
export function TrainingCard(props: Readonly<TrainingCardProps>) {
  const { queue, now } = props;
  const { training, end } = queue;
  return (
    <Paper withBorder radius="md" p="md" component="section">
      <Stack gap="sm">
        <Group justify="space-between" gap="md">
          <Group gap="sm" wrap="nowrap" style={{ flex: "1 1 260px" }}>
            <TrainingQueueIcon size={32} alt="" />
            <Box style={{ minWidth: 0 }}>
              <Headline {...props} />
            </Box>
          </Group>
          {queue.entries.length > 0 && (
            <Box>
              <Text size="sm" fw={600}>
                {formatCountOf(queue.entries.length, "level", "levels")} in the
                queue
              </Text>
              {end !== undefined && (
                <Text
                  size="sm"
                  c={end - now < ENDING_SOON_MS ? "orange" : "dimmed"}
                >
                  Queue ends {formatRelative(end, now)}
                </Text>
              )}
            </Box>
          )}
        </Group>
        {training && (
          <Group gap="sm" wrap="nowrap">
            <Progress
              value={training.progress * 100}
              style={{ flex: 1 }}
              aria-label={`Level ${skillLevelRomanNumeral(training.level)} trained`}
            />
            <Text size="sm">{formatPercent(training.progress)}</Text>
          </Group>
        )}
      </Stack>
    </Paper>
  );
}
