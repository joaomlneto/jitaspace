"use client";

import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import {
  Anchor,
  Badge,
  Breadcrumbs,
  Button,
  Container,
  Group,
  Paper,
  Progress,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { IconChevronRight, IconMeteor, IconMoon } from "@tabler/icons-react";

import { useGetFwSystems, useGetIncursions } from "@jitaspace/esi-client";
import {
  AllianceName,
  CorporationName,
  FactionName,
  SolarSystemSovereigntyAvatar,
} from "@jitaspace/eve-components";
import {
  CategoryDestroyCapsuleerIcon,
  CategoryFactionalWarfareIcon,
  CategoryLoseShipIcon,
  CategoryNpcActivityIcon,
  CategorySovereigntyIcon,
  ControlJumpToIcon,
  SystemOpenWindowIcon,
  WindowIncursionsIcon,
} from "@jitaspace/eve-icons";
import {
  useAllSolarSystemJumps,
  useAllSolarSystemKills,
  useSelectedCharacter,
  useSolarSystemCostIndices,
  useSolarSystemSovereignty,
} from "@jitaspace/hooks";
import {
  FactionAvatar,
  formatSecurityStatus,
  isLightSecurityStatus,
  PlanetAvatar,
  Position3DText,
  securityStatusBand,
  securityStatusColor,
  SolarSystemSecurityStatusBadge,
  SolarSystemStarAvatar,
  StarAvatar,
  StargateAvatar,
  StationAvatar,
} from "@jitaspace/ui";

import type { SolarSystemSdeInfo, SystemPlanet, SystemStargate } from "./types";
import { SetAutopilotDestinationActionIcon } from "~/components/ActionIcon";
import {
  ConstellationAnchor,
  RegionAnchor,
  StationAnchor,
} from "~/components/Anchor";
import { SectionHeader } from "~/components/Home";
import { SolarSystem3D } from "~/components/SolarSystem3D";
import { CostIndexHistory, formatCostIndex } from "./CostIndexHistory";
import classes from "./page.module.css";

interface SovereigntyEntry {
  alliance_id?: number;
  corporation_id?: number;
  faction_id?: number;
}

/** Coarse security band shown next to the system name. */
function getSecurityBand(securityStatus: number, isWormhole: boolean): string {
  if (isWormhole) return "W-Space";
  return securityStatusBand(securityStatus);
}

/** Format a numeric value with a unit suffix, or an em dash when absent. */
function withUnit(value: number | null | undefined, unit: string): string {
  return value == null ? "—" : `${value.toLocaleString()} ${unit}`;
}

/**
 * Stringify a number, or an em dash when absent. The SDE types mark some
 * numeric fields as required but the data can omit them, so accept nullish.
 */
function formatNumber(value: number | null | undefined): string {
  return value == null ? "—" : value.toString();
}

/** A single labelled live-activity metric. */
function StatTile({
  icon,
  label,
  value,
  accent,
  loading,
}: Readonly<{
  icon: ReactNode;
  label: string;
  value: ReactNode;
  accent?: string;
  loading?: boolean;
}>) {
  return (
    <Paper p="md" radius="md">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
        <Text size="xs" c="dimmed" className={classes.statLabel}>
          {label}
        </Text>
        {icon}
      </Group>
      <Text
        component="div"
        className={classes.statValue}
        mt="sm"
        style={accent ? { color: accent } : undefined}
      >
        {loading ? <Skeleton height={22} width={52} /> : value}
      </Text>
    </Paper>
  );
}

/** Key/value pair used in the System Information panel. */
function InfoItem({
  label,
  value,
}: Readonly<{ label: string; value: ReactNode }>) {
  return (
    <div>
      <Text size="xs" c="dimmed" className={classes.statLabel}>
        {label}
      </Text>
      <Text component="div" size="sm" mt={2}>
        {value}
      </Text>
    </div>
  );
}

/** A boolean SDE trait rendered as an on/off chip. */
function FlagChip({
  label,
  active,
}: Readonly<{ label: string; active?: boolean }>) {
  return (
    <Badge
      variant={active ? "filled" : "outline"}
      color={active ? "eve_primary" : "gray"}
      c={active ? undefined : "dimmed"}
      className={classes.flag}
      styles={active ? undefined : { root: { opacity: 0.55 } }}
    >
      {label}
    </Badge>
  );
}

/** A planet with its moon / belt tally. */
function PlanetRow({ planet }: Readonly<{ planet: SystemPlanet }>) {
  const { planetId, moonCount: moons, beltCount: belts } = planet;
  return (
    <Anchor
      component={Link}
      href={`/planet/${planetId}`}
      underline="never"
      c="inherit"
      className={classes.row}
    >
      <PlanetAvatar typeId={planet.typeId} size="md" radius={999} />
      <Text span fw={500} style={{ flex: 1, minWidth: 0 }}>
        {planet.name}
      </Text>
      <Group gap={6} wrap="nowrap">
        {moons > 0 && (
          <Badge
            size="sm"
            variant="light"
            color="gray"
            leftSection={<IconMoon size={12} />}
          >
            {moons}
          </Badge>
        )}
        {belts > 0 && (
          <Badge
            size="sm"
            variant="light"
            color="gray"
            leftSection={<IconMeteor size={12} />}
          >
            {belts}
          </Badge>
        )}
      </Group>
    </Anchor>
  );
}

/** A stargate rendered as a jump to its destination system. */
function StargateConnection({
  stargate: { typeId, destination },
}: Readonly<{ stargate: SystemStargate }>) {
  if (!destination) return null;
  return (
    <Anchor
      component={Link}
      href={`/system/${destination.id}`}
      underline="never"
      c="inherit"
      className={classes.row}
    >
      <StargateAvatar typeId={typeId} size="sm" radius={999} />
      <SolarSystemSecurityStatusBadge
        securityStatus={destination.securityStatus}
        size="sm"
      />
      <Text span style={{ flex: 1, minWidth: 0 }}>
        {destination.name}
      </Text>
      <IconChevronRight size={16} color="var(--mantine-color-dimmed)" />
    </Anchor>
  );
}

/** Resolve the sovereignty holder to the right named entity. */
function SovereigntyLabel({ sov }: Readonly<{ sov: SovereigntyEntry }>) {
  if (sov.alliance_id)
    return <AllianceName span allianceId={sov.alliance_id} />;
  if (sov.corporation_id)
    return <CorporationName span corporationId={sov.corporation_id} />;
  if (sov.faction_id) return <FactionName span factionId={sov.faction_id} />;
  return null;
}

interface FactionWarfare {
  contested: string;
  owner_faction_id: number;
  victory_points: number;
  victory_points_threshold: number;
}

interface Incursion {
  faction_id: number;
  has_boss: boolean;
  influence: number;
  state: string;
}

/** Sovereignty / faction-warfare / incursion status; null when none apply. */
function SystemControlPanels({
  systemId,
  sov,
  fw,
  incursion,
}: Readonly<{
  systemId: number;
  sov?: SovereigntyEntry;
  fw?: FactionWarfare;
  incursion?: Incursion;
}>) {
  const hasSovereignty = Boolean(
    sov?.alliance_id ?? sov?.corporation_id ?? sov?.faction_id,
  );
  const hasFactionWarfare = fw != null;
  const hasIncursion = incursion != null;

  if (hasSovereignty || hasFactionWarfare || hasIncursion) {
    return (
      <SimpleGrid
        cols={{ base: 1, md: hasFactionWarfare && hasIncursion ? 2 : 1 }}
        spacing="md"
      >
        {hasSovereignty && sov && (
          <Paper p="md" radius="md">
            <Group gap="sm" wrap="nowrap">
              <CategorySovereigntyIcon
                size={22}
                color="var(--mantine-color-eve_primary-4)"
                alt=""
              />
              <SolarSystemSovereigntyAvatar
                solarSystemId={systemId}
                size={34}
                radius={999}
              />
              <div style={{ minWidth: 0 }}>
                <Text size="xs" c="dimmed" className={classes.statLabel}>
                  Sovereignty
                </Text>
                <Text fw={600}>
                  <SovereigntyLabel sov={sov} />
                </Text>
              </div>
            </Group>
          </Paper>
        )}

        {fw && (
          <Paper p="md" radius="md">
            <Group justify="space-between" mb="xs">
              <Group gap="xs">
                <CategoryFactionalWarfareIcon
                  size={18}
                  color="var(--mantine-color-orange-5)"
                  alt=""
                />
                <Text fw={600}>Faction Warfare</Text>
              </Group>
              <Badge
                variant="light"
                color={fw.contested === "contested" ? "orange" : "gray"}
                tt="capitalize"
              >
                {fw.contested}
              </Badge>
            </Group>
            <Group gap={6} mb={6}>
              <FactionAvatar factionId={fw.owner_faction_id} size={20} />
              <Text size="sm">
                <FactionName span factionId={fw.owner_faction_id} />
              </Text>
            </Group>
            <Progress
              value={
                fw.victory_points_threshold > 0
                  ? (fw.victory_points / fw.victory_points_threshold) * 100
                  : 0
              }
              color="orange"
              size="sm"
            />
            <Text size="xs" c="dimmed" mt={4}>
              {fw.victory_points.toLocaleString()} /{" "}
              {fw.victory_points_threshold.toLocaleString()} victory points
            </Text>
          </Paper>
        )}

        {incursion && (
          <Paper p="md" radius="md">
            <Group justify="space-between" mb="xs">
              <Group gap="xs">
                <WindowIncursionsIcon size={18} alt="" />
                <Text fw={600}>Incursion</Text>
              </Group>
              <Badge variant="light" color="red" tt="capitalize">
                {incursion.state}
              </Badge>
            </Group>
            <Group gap={6} mb={6}>
              <FactionAvatar factionId={incursion.faction_id} size={20} />
              <Text size="sm">
                <FactionName span factionId={incursion.faction_id} />
              </Text>
              {incursion.has_boss && (
                <Badge size="sm" variant="outline" color="red">
                  Boss
                </Badge>
              )}
            </Group>
            <Progress value={incursion.influence * 100} color="red" size="sm" />
            <Text size="xs" c="dimmed" mt={4}>
              {(incursion.influence * 100).toFixed(0)}% influence
            </Text>
          </Paper>
        )}
      </SimpleGrid>
    );
  }

  return null;
}

/** The "System Information" panel: physical data, faction owner and traits. */
function SystemInfoSection({ sde }: Readonly<{ sde: SolarSystemSdeInfo }>) {
  return (
    <section>
      <SectionHeader title="System Information" />
      <Paper p="lg" radius="md">
        <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="lg">
          <InfoItem
            label="Security Status"
            value={sde.securityStatus.toFixed(2)}
          />
          <InfoItem label="Security Class" value={sde.securityClass ?? "—"} />
          <InfoItem label="Star Type" value={sde.star?.spectralClass ?? "—"} />
          <InfoItem
            label="Temperature"
            value={withUnit(sde.star?.temperature, "K")}
          />
          <InfoItem label="Luminosity" value={formatNumber(sde.luminosity)} />
          <InfoItem label="Radius" value={withUnit(sde.radius, "m")} />
          {sde.wormholeClassId !== null && (
            <InfoItem
              label="Wormhole Class"
              value={String(sde.wormholeClassId)}
            />
          )}
          <InfoItem
            label="Position"
            value={
              <Position3DText
                size="xs"
                position={
                  sde.position
                    ? [sde.position.x, sde.position.y, sde.position.z]
                    : undefined
                }
              />
            }
          />
        </SimpleGrid>

        {sde.faction && (
          <Group gap="sm" mt="lg">
            <FactionAvatar factionId={sde.faction.id} size={28} radius={999} />
            <div>
              <Text size="xs" c="dimmed" className={classes.statLabel}>
                Faction
              </Text>
              <Text size="sm" fw={500}>
                {sde.faction.name}
              </Text>
            </div>
          </Group>
        )}

        <Group gap="xs" mt="lg">
          <FlagChip label="Trade Hub" active={sde.isHub} />
          <FlagChip label="Border" active={sde.isBorder} />
          <FlagChip label="Fringe" active={sde.isFringe} />
          <FlagChip label="Corridor" active={sde.isCorridor} />
          <FlagChip label="International" active={sde.isInternational} />
          <FlagChip label="Regional" active={sde.isRegional} />
        </Group>
      </Paper>
    </section>
  );
}

const EXTERNAL_TOOLS = [
  {
    label: "DOTLAN",
    href: (id: number) => `https://evemaps.dotlan.net/system/${id}`,
  },
  {
    label: "zKillboard",
    href: (id: number) => `https://zkillboard.com/system/${id}`,
  },
  { label: "Eveeye", href: (id: number) => `https://eveeye.com/?s=${id}` },
  {
    label: "Adam4EVE",
    href: (id: number) => `https://www.adam4eve.eu/location.php?id=${id}`,
  },
];

export default function Page({
  systemId,
  systemName,
  sde,
}: Readonly<{
  systemId: number;
  systemName: string;
  sde: SolarSystemSdeInfo;
}>) {
  const character = useSelectedCharacter();
  const sov = useSolarSystemSovereignty(systemId) as
    | SovereigntyEntry
    | undefined;
  const { data: costIndices } = useSolarSystemCostIndices();
  const { data: allJumps } = useAllSolarSystemJumps();
  const { data: allKills } = useAllSolarSystemKills();
  const { data: incursions } = useGetIncursions();
  const { data: fwSystems } = useGetFwSystems();
  const [show3D, setShow3D] = useState(false);

  const { securityStatus, star, planets, stargates, stations } = sde;
  const secColor = securityStatusColor(securityStatus);
  const isWormhole = securityStatus < -0.9;
  const band = getSecurityBand(securityStatus, isWormhole);
  const secColorStyle = { "--sec-color": secColor } as CSSProperties;

  const moonCount = planets.reduce((sum, p) => sum + p.moonCount, 0);
  const beltCount = planets.reduce((sum, p) => sum + p.beltCount, 0);

  const jumps = allJumps?.data.find(
    (j) => j.system_id === systemId,
  )?.ship_jumps;
  const kills = allKills?.data.find((k) => k.system_id === systemId);
  const incursion = incursions?.data.find(
    (i) =>
      i.infested_solar_systems.includes(systemId) ||
      i.staging_solar_system_id === systemId,
  );
  const fw = fwSystems?.data.find((s) => s.solar_system_id === systemId);

  const hasSovereignty = Boolean(
    sov?.alliance_id ?? sov?.corporation_id ?? sov?.faction_id,
  );
  const systemCostIndices = Object.hasOwn(costIndices, systemId)
    ? (costIndices[systemId]?.cost_indices ?? [])
    : [];

  return (
    <Container size="lg" py="md">
      <Stack gap="xl">
        {/* ---- Hero ---- */}
        <Paper p="xl" radius="md" className={classes.hero}>
          <div className={classes.heroGlow} style={secColorStyle} aria-hidden />
          <Group
            align="flex-start"
            gap="xl"
            wrap="wrap"
            className={classes.heroInner}
          >
            <div className={classes.starWrap} style={secColorStyle}>
              <SolarSystemStarAvatar
                typeId={star?.typeId}
                size={112}
                radius={999}
              />
            </div>
            <Stack gap="sm" style={{ flex: "1 1 320px", minWidth: 0 }}>
              <Breadcrumbs>
                {sde.region && (
                  <RegionAnchor regionId={sde.region.id} size="sm">
                    {sde.region.name}
                  </RegionAnchor>
                )}
                <ConstellationAnchor
                  constellationId={sde.constellation.id}
                  size="sm"
                >
                  {sde.constellation.name}
                </ConstellationAnchor>
              </Breadcrumbs>
              <Group gap="sm" align="center">
                <Title order={1} className={classes.title}>
                  {systemName}
                </Title>
                {character && (
                  <SetAutopilotDestinationActionIcon
                    characterId={character.characterId}
                    destinationId={systemId}
                  />
                )}
              </Group>

              <Group gap="sm" align="center">
                <span
                  className={classes.secPill}
                  style={{
                    backgroundColor: secColor,
                    color: isLightSecurityStatus(securityStatus)
                      ? "var(--mantine-color-black)"
                      : "var(--mantine-color-white)",
                  }}
                >
                  {formatSecurityStatus(securityStatus)}
                </span>
                <Text fw={600} className={classes.band}>
                  {band}
                </Text>
                {hasSovereignty && sov && (
                  <div className={classes.holderChip}>
                    <SolarSystemSovereigntyAvatar
                      solarSystemId={systemId}
                      size={22}
                      radius={999}
                    />
                    <Text span size="sm" fw={500}>
                      <SovereigntyLabel sov={sov} />
                    </Text>
                  </div>
                )}
              </Group>

              <Text size="sm" c="dimmed">
                {planets.length} planets · {moonCount} moons · {beltCount} belts
                · {stations.length} stations · {stargates.length} gates
              </Text>

              <Group gap="xs" mt={4}>
                {EXTERNAL_TOOLS.map((tool) => (
                  <Button
                    key={tool.label}
                    component={Link}
                    href={tool.href(systemId)}
                    target="_blank"
                    size="xs"
                    leftSection={
                      <SystemOpenWindowIcon
                        size={13}
                        color="currentColor"
                        alt=""
                      />
                    }
                  >
                    {tool.label}
                  </Button>
                ))}
              </Group>
            </Stack>
          </Group>
        </Paper>

        {/* ---- Live activity (last hour) ---- */}
        <section>
          <SectionHeader title="Activity · Last Hour" />
          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="md">
            <StatTile
              icon={
                <ControlJumpToIcon
                  size={18}
                  color="var(--mantine-color-teal-4)"
                  alt=""
                />
              }
              label="Ship Jumps"
              value={(jumps ?? 0).toLocaleString()}
              accent="var(--mantine-color-teal-4)"
              loading={allJumps === undefined}
            />
            <StatTile
              icon={
                <CategoryLoseShipIcon
                  size={18}
                  color="var(--mantine-color-red-5)"
                  alt=""
                />
              }
              label="Ship Kills"
              value={(kills?.ship_kills ?? 0).toLocaleString()}
              accent="var(--mantine-color-red-5)"
              loading={allKills === undefined}
            />
            <StatTile
              icon={
                <CategoryDestroyCapsuleerIcon
                  size={18}
                  color="var(--mantine-color-grape-4)"
                  alt=""
                />
              }
              label="Pod Kills"
              value={(kills?.pod_kills ?? 0).toLocaleString()}
              accent="var(--mantine-color-grape-4)"
              loading={allKills === undefined}
            />
            <StatTile
              icon={
                <CategoryNpcActivityIcon
                  size={18}
                  color="var(--mantine-color-orange-5)"
                  alt=""
                />
              }
              label="NPC Kills"
              value={(kills?.npc_kills ?? 0).toLocaleString()}
              accent="var(--mantine-color-orange-5)"
              loading={allKills === undefined}
            />
          </SimpleGrid>
        </section>

        {/* ---- Control: sovereignty / faction warfare / incursion ---- */}
        <SystemControlPanels
          systemId={systemId}
          sov={sov}
          fw={fw}
          incursion={incursion}
        />

        {/* ---- Celestials + connections ---- */}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
          <div>
            <SectionHeader title="Celestials" count={planets.length} />
            <Stack gap={2}>
              {star && (
                <div className={classes.row}>
                  <StarAvatar typeId={star.typeId} size="md" radius={999} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text span fw={500}>
                      {star.name}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {star.spectralClass} · {withUnit(star.temperature, "K")}
                    </Text>
                  </div>
                </div>
              )}
              {planets.map((planet) => (
                <PlanetRow key={planet.planetId} planet={planet} />
              ))}
              {!star && planets.length === 0 && (
                <Text size="sm" c="dimmed">
                  No star or planets in this system.
                </Text>
              )}
            </Stack>
          </div>

          <div>
            <SectionHeader title="Stargates" count={stargates.length} />
            <Stack gap={2} mb="lg">
              {stargates.map((stargate) => (
                <StargateConnection
                  key={stargate.stargateId}
                  stargate={stargate}
                />
              ))}
              {stargates.length === 0 && (
                <Text size="sm" c="dimmed">
                  {isWormhole
                    ? "No stargates — this system is only reachable by wormhole."
                    : "No stargates in this system."}
                </Text>
              )}
            </Stack>

            <SectionHeader title="Stations" count={stations.length} />
            <Stack gap={2}>
              {stations.map(({ stationId, name, typeId }) => (
                <StationAnchor
                  key={stationId}
                  stationId={stationId}
                  underline="never"
                  c="inherit"
                  className={classes.row}
                >
                  <StationAvatar typeId={typeId} size="sm" radius={999} />
                  <Text span style={{ flex: 1, minWidth: 0 }}>
                    {name}
                  </Text>
                </StationAnchor>
              ))}
              {stations.length === 0 && (
                <Text size="sm" c="dimmed">
                  No NPC stations in this system.
                </Text>
              )}
            </Stack>
          </div>
        </SimpleGrid>

        {/* ---- Industry cost indices: now (ESI) and over time (our record) ---- */}
        {/* ESI lists every system with indices, so one it does not list has
            no history to chart either. */}
        {systemCostIndices.length > 0 && (
          <section>
            <SectionHeader title="Industry Indices" />
            <Stack gap="md">
              <SimpleGrid cols={{ base: 2, sm: 3, md: 6 }} spacing="md">
                {systemCostIndices.map((index) => (
                  <Paper key={index.activity} p="md" radius="md">
                    <Text size="xs" c="dimmed" className={classes.statLabel}>
                      {index.activity.replaceAll("_", " ")}
                    </Text>
                    <Text className={classes.statValue} mt="sm">
                      {formatCostIndex(index.cost_index)}
                    </Text>
                  </Paper>
                ))}
              </SimpleGrid>
              <CostIndexHistory systemId={systemId} />
            </Stack>
          </section>
        )}

        {/* ---- System information ---- */}
        <SystemInfoSection sde={sde} />

        {/* ---- 3D system map (loaded on demand — pulls in three.js) ---- */}
        <section>
          <SectionHeader title="System Map" />
          <Paper p="lg" radius="md">
            {show3D ? (
              <Stack gap="sm">
                <SolarSystem3D solarSystemId={systemId} />
                <Group justify="flex-end">
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => setShow3D(false)}
                  >
                    Hide 3D map
                  </Button>
                </Group>
              </Stack>
            ) : (
              <Group justify="space-between" wrap="nowrap">
                <Text size="sm" c="dimmed">
                  Explore the star, planets, moons, stations and stargates in an
                  interactive 3D view.
                </Text>
                <Button size="xs" onClick={() => setShow3D(true)}>
                  Show 3D map
                </Button>
              </Group>
            )}
          </Paper>
        </section>
      </Stack>
    </Container>
  );
}
