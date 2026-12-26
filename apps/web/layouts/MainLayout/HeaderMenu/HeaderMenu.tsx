"use client";

import { Suspense, useMemo } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Box, Burger, Container, Group } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { openContextModal } from "@mantine/modals";

import { useAuthenticatedCharacterIds } from "@jitaspace/hooks";
import { LoginWithEveOnlineButton } from "@jitaspace/ui";

import { HoverPrefetchLink } from "~/components/Link";
import { NotificationFeedButton } from "~/components/Notifications";
import { ServerStatusIndicator } from "~/components/ServerStatus/ServerStatusIndicator";
import { jitaApps } from "~/config/apps";
import UserButton from "~/layouts/MainLayout/UserButton";
import { DesktopNavMenu } from "./DesktopNavMenu";
import classes from "./HeaderMenu.module.css";
import { HeaderSearchButton } from "./HeaderSearchButton";
import { MobileNavDrawer } from "./MobileNavDrawer";

/**
 * The nav group that owns the current route, chosen by the longest matching app
 * URL. Falls back to the first path segment for apps whose configured URL is a
 * deeper default, so e.g. Travel's "/travel/jita/amarr" still matches any
 * /travel/* page. A match on the app's own URL outranks a first-segment match
 * of the same length, so /freelance belongs to the Universe board rather than
 * to the Character app at /freelance/mine, whose first segment it also is.
 * Returns null on routes no group owns (e.g. the home page).
 */
export function activeGroupName(pathname: string): string | null {
  let bestLen = 0;
  let bestName: string | null = null;
  for (const group of Object.values(jitaApps)) {
    for (const app of Object.values(group.apps)) {
      if (!app.url) continue;
      const segment = `/${app.url.split("/")[1] ?? ""}`;
      let len = 0;
      if (pathname === app.url || pathname.startsWith(`${app.url}/`)) {
        len = app.url.length;
      } else if (
        segment.length > 1 &&
        (pathname === segment || pathname.startsWith(`${segment}/`))
      ) {
        len = segment.length - 0.5;
      }
      if (len > bestLen) {
        bestLen = len;
        bestName = group.name;
      }
    }
  }
  return bestName;
}

/**
 * The desktop nav row. Split out so the `usePathname` read (in
 * ActiveDesktopNavGroup) can live inside a <Suspense> boundary: a null pathname
 * renders every trigger un-highlighted, which is the static-shell fallback.
 */
function DesktopNavGroup({ pathname }: { pathname: string | null }) {
  const activeName = useMemo(
    () => (pathname ? activeGroupName(pathname) : null),
    [pathname],
  );
  return (
    <Group h="100%" gap={2} visibleFrom="sm" wrap="nowrap">
      {Object.values(jitaApps).map((group) => (
        <DesktopNavMenu
          key={group.name}
          label={group.name}
          Icon={group.Icon}
          apps={group.apps}
          active={group.name === activeName}
        />
      ))}
    </Group>
  );
}

/**
 * Highlights the active section from usePathname. On dynamic routes (e.g.
 * /contracts/[id]) usePathname is request-time data that Next 16 cacheComponents
 * only allows inside a <Suspense> boundary, so HeaderMenu wraps this and falls
 * back to an un-highlighted nav in the prerendered shell.
 */
function ActiveDesktopNavGroup() {
  const pathname = usePathname();
  return <DesktopNavGroup pathname={pathname} />;
}

/**
 * Top navigation header for the MainLayout. Labelled "mega menu"-style
 * dropdowns (Character / Universe / About) replace the older
 * icon-only triggers, alongside a Spotlight-backed search box and the character
 * menu. Responsive: trigger labels and the full search box appear on wider
 * screens, and it collapses to the character avatar (opening the same character
 * menu) plus a burger + full-screen drawer below `sm`.
 */
export function HeaderMenu() {
  const [drawerOpened, { toggle: toggleDrawer, close: closeDrawer }] =
    useDisclosure(false);
  const characterIds = useAuthenticatedCharacterIds();

  return (
    <Box h="100%">
      <div className={classes.header}>
        <Container size="xl" h="100%" p={0}>
          <Group justify="space-between" h="100%" gap="xs" wrap="nowrap">
            <Group h="100%" gap="lg" wrap="nowrap">
              <Group h="100%" gap="sm" wrap="nowrap">
                {/* In every page's header, so it prefetches on intent rather
                    than on sight (see HoverPrefetchLink). */}
                <HoverPrefetchLink href="/" className={classes.logo}>
                  <Image
                    src="/logo-small.svg"
                    alt="Jita logo"
                    width={32}
                    height={32}
                  />
                </HoverPrefetchLink>
                <ServerStatusIndicator />
              </Group>

              <Suspense fallback={<DesktopNavGroup pathname={null} />}>
                <ActiveDesktopNavGroup />
              </Suspense>
            </Group>

            <Group gap="xs" wrap="nowrap">
              <Group gap="xs" visibleFrom="sm" wrap="nowrap">
                <HeaderSearchButton />
              </Group>
              {/* One feed for both layouts: beside the character button. */}
              <NotificationFeedButton />
              <Group gap="xs" visibleFrom="sm" wrap="nowrap">
                {characterIds.length > 0 && <UserButton />}
                {characterIds.length === 0 && (
                  <LoginWithEveOnlineButton
                    size="small"
                    onClick={() => {
                      openContextModal({
                        modal: "login",
                        title: "Login",
                        size: "xl",
                        centered: false,
                        innerProps: {},
                      });
                    }}
                  />
                )}
              </Group>

              <Group gap="xs" hiddenFrom="sm" wrap="nowrap">
                {characterIds.length > 0 && <UserButton compact />}
                <Burger
                  className={classes.burger}
                  opened={drawerOpened}
                  onClick={toggleDrawer}
                  aria-label="Toggle navigation"
                />
              </Group>
            </Group>
          </Group>
        </Container>
      </div>
      <MobileNavDrawer opened={drawerOpened} close={closeDrawer} />
    </Box>
  );
}
