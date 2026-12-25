import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { askMate } from "@/api/mate";
import { GroupCardPicker } from "@/components/target/GroupCardPicker";
import { TargetPickerSheet } from "@/components/target/TargetPickerSheet";
import { useTargetDefault } from "@/components/target/useTargetDefault";
import { useRepositories } from "@/db/RepositoriesProvider";
import { createMateExpense, loadMateCard, type MateExpense } from "@/lib/mate";
import { useIsOnline } from "@/lib/network/useIsOnline";
import type { Target } from "@/lib/target";
import { setVoiceSavedHandler } from "@/lib/voice/afterVoiceSave";
import { useExpenseChanges } from "@/stores/expenseChanges";
import { setSubmitHandler, useMate } from "@/stores/mate";

import { MatePopup } from "./MatePopup";
import { groupIdOfPage } from "./pageGroup";

const EDIT_ROUTE = "/transaction/new";
const GROUP_ROUTE = "/group/edit";
const SUMMARY_ROUTE = "/group/summary";

/** A page opened from the chat. Mate comes back when the user leaves it. */
type Trip = { route: string; arrived: boolean; sentence?: string; knownGroups?: Set<string> };
type Picking = { sentence: string; done: (groupId: string | null) => void };

/** Mounted once under the root stack; nothing is read from the database before the first open. */
export function MateHost() {
  const repos = useRepositories();
  // "Gửi" in the Voice tab of Thêm chi tiêu (#554) hands the saved expense over to the chat.
  useEffect(() => {
    setVoiceSavedHandler((txnId) => {
      useMate.getState().openPopup();
      void useMate.getState().receive(async () => {
        const card = await loadMateCard(repos, txnId);
        return card ? [{ text: "", card }] : [];
      });
    });
    return () => setVoiceSavedHandler(null);
  }, [repos]);

  const open = useMate((s) => s.open);
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) setEverOpened(true);
  return everOpened ? <MateChat /> : null;
}

/** Connects the popup to the app: the group card, saving expenses, and the pages the chat leads to. */
function MateChat() {
  const router = useRouter();
  const pathname = usePathname();
  const { id: pageId } = useGlobalSearchParams<{ id?: string }>();
  const repos = useRepositories();
  const online = useIsOnline();
  const pageGroup = groupIdOfPage(pathname, pageId);
  const target = useTargetDefault({ fromGroupId: pageGroup ?? undefined });
  const [picking, setPicking] = useState<Picking | null>(null);
  const trip = useRef<Trip | null>(null);
  const mate = useRef<MateExpense | null>(null);

  // The handler outlives renders, so it reads the current values from here.
  const live = useRef({ online, target });
  const waiters = useRef<(() => void)[]>([]);
  useEffect(() => {
    live.current = { online, target };
    if (target.loaded) waiters.current.splice(0).forEach((go) => go());
  });

  // The chat stays mounted, so each open looks at the page in front: a group's page chooses that group, other
  // pages go back to the last used one. The same page context again keeps a "Đổi nhóm" choice.
  const isOpen = useMate((s) => s.open);
  const openedFrom = useRef<string | null>(pageGroup);
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    const opening = isOpen && !wasOpen.current;
    wasOpen.current = isOpen;
    if (!opening || pageGroup === openedFrom.current) return;
    openedFrom.current = pageGroup;
    const next = target.reselect(pageGroup ?? undefined);
    if (next) live.current = { ...live.current, target: { ...live.current.target, target: next } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const leaveFor = useCallback(
    (next: Trip, params: Record<string, string>) => {
      trip.current = next;
      useMate.getState().closePopup();
      router.push({ pathname: next.route as typeof EDIT_ROUTE, params });
    },
    [router],
  );
  const createGroup = useCallback(
    (name: string, sentence?: string) => {
      const knownGroups = new Set(live.current.target.groups.map((g) => g.id));
      leaveFor({ route: GROUP_ROUTE, arrived: false, sentence, knownGroups }, name ? { name } : {});
    },
    [leaveFor],
  );

  useEffect(() => {
    const handler = createMateExpense({
      repos,
      now: () => new Date(),
      isOnline: () => live.current.online,
      askAi: askMate,
      onSlow: (reply) => useMate.getState().setSlow(reply),
      onSlowEnd: () => useMate.getState().setSlow(null),
      currentGroupId: async () => {
        if (!live.current.target.loaded) await new Promise<void>((go) => waiters.current.push(go));
        const t = live.current.target.target;
        return t.kind === "group" ? t.groupId : null;
      },
      selectGroup: async (id) => {
        // Read from the database: a group created a moment ago may not be in the loaded list yet.
        const g = await repos.groups.getGroup(id);
        live.current.target.choose({ kind: "group", groupId: g.id, name: g.name, icon: g.icon, ended: false });
      },
      pickGroup: (sentence) => new Promise((done) => setPicking({ sentence, done })),
      createGroup,
      openManual: (sentence, groupId) => {
        leaveFor({ route: EDIT_ROUTE, arrived: false }, { groupId, note: sentence });
      },
      onSaved: () => useExpenseChanges.getState().bump(),
    });
    mate.current = handler;
    setSubmitHandler(handler.submit);
    return () => setSubmitHandler(null);
  }, [repos, createGroup, leaveFor]);

  // Back from the edit form or "Tạo nhóm": show the chat again, and run the sentence that waited for the group.
  useEffect(() => {
    const t = trip.current;
    if (!t) return;
    if (pathname === t.route) {
      t.arrived = true;
      return;
    }
    if (!t.arrived) return;
    trip.current = null;
    useMate.getState().openPopup();
    const { sentence, knownGroups } = t;
    if (!sentence || !knownGroups) return;
    void repos.groups.listGroups().then((groups) => {
      const created = groups.find((g) => !knownGroups.has(g.id));
      if (created) void useMate.getState().receive(() => mate.current!.runIn(sentence, created.id));
    });
  }, [pathname, repos]);

  /** Tổng kết is where the user goes on from here, so Mate does not come back by itself. */
  const openSummary = (groupId: string) => {
    useMate.getState().closePopup();
    if (pathname === SUMMARY_ROUTE && pageId === groupId) return;
    router.push({ pathname: SUMMARY_ROUTE, params: { id: groupId } });
  };

  const finishPicking = (groupId: string | null) => {
    picking?.done(groupId);
    setPicking(null);
  };
  const choose = (t: Target) => {
    if (t.kind === "group") finishPicking(t.groupId);
  };
  const sheet = {
    groups: target.groups,
    lastUsedByGroup: target.lastUsedByGroup,
    memberCounts: target.memberCounts,
    now: target.now,
  };

  return (
    <MatePopup
      onOpenSummary={openSummary}
      onFix={(txnId) => leaveFor({ route: EDIT_ROUTE, arrived: false }, { transactionId: txnId })}
      groupCardSlot={
        target.loaded ? (
          <View testID="mate-group">
            <GroupCardPicker
              {...sheet}
              value={target.target}
              onChange={target.choose}
              onCreateGroup={() => createGroup("")}
            />
            <TargetPickerSheet
              {...sheet}
              visible={picking !== null}
              selected={null}
              onSelect={choose}
              onClose={() => finishPicking(null)}
              onCreateGroup={() => createGroup("", picking?.sentence)}
            />
          </View>
        ) : null
      }
    />
  );
}
