import React, { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  getCrew,
  listCrews,
  type CrewDetail,
  type CrewWithMembers,
} from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";
import { useCrewHostReminders } from "@/hooks/useCrewHostReminders";

// Mounted once at the root (next to RitualRemindersHost). Loads each crew's
// detail (which includes its sessions) and hands them off to the reminder
// scheduler. Detail fetches are cheap — most users have a small handful of
// crews — and react-query's cache keeps this off the hot path.
export function CrewHostRemindersHost() {
  const { user } = useAppContext();

  const { data: crews } = useQuery({
    queryKey: ["crews"],
    queryFn: () => listCrews(),
    enabled: !!user,
  });

  const crewList = (crews ?? []) as CrewWithMembers[];
  const detailQueries = useQueries({
    queries: crewList.map((c) => ({
      queryKey: ["crew", String(c.id)],
      queryFn: () => getCrew(c.id),
      enabled: !!user,
      staleTime: 5 * 60 * 1000,
    })),
  });

  const details = useMemo(() => {
    const out: CrewDetail[] = [];
    for (const q of detailQueries) {
      if (q.data) out.push(q.data as CrewDetail);
    }
    return out;
  }, [detailQueries]);

  useCrewHostReminders(details);
  return null;
}
