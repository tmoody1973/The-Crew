import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { listContacts, listRituals } from "@workspace/api-client-react";
import { useAppContext } from "@/context/AppContext";
import { useRitualReminders } from "@/hooks/useRitualReminders";

export function RitualRemindersHost() {
  const { user } = useAppContext();
  const { data: contacts } = useQuery({
    queryKey: ["contacts"],
    queryFn: () => listContacts(),
    enabled: !!user,
  });
  const { data: rituals } = useQuery({
    queryKey: ["rituals"],
    queryFn: () => listRituals(),
    enabled: !!user,
  });
  const contactsById = useMemo(
    () => new Map((contacts ?? []).map((c) => [c.id, { name: c.name, timezone: c.timezone }])),
    [contacts],
  );
  useRitualReminders(rituals, contactsById);
  return null;
}
