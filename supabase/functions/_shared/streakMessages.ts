export type StreakNotificationType =
  | "reminder"
  | "risk"
  | "last_call"
  | "broken"
  | "milestone";

export interface StreakMessage {
  title: string;
  body: string;
  url: string;
  category: string;
}

const MESSAGES: Record<StreakNotificationType, StreakMessage> = {
  reminder: {
    title: "Foguinho",
    body: "Ainda não estudaste hoje. 5 minutinhos chegam para manter o teu Foguinho 🔥",
    url: "/",
    category: "streak",
  },
  risk: {
    title: "Foguinho",
    body: "Atenção! Faltam 3 horas para perderes o teu Foguinho de {n} dias.",
    url: "/",
    category: "streak",
  },
  last_call: {
    title: "Foguinho",
    body: "Última hora! Uma lição rápida e o teu Foguinho de {n} dias está salvo.",
    url: "/",
    category: "streak",
  },
  broken: {
    title: "Foguinho",
    body: "O teu Foguinho apagou, mas não faz mal. Acende um novo hoje 💪",
    url: "/",
    category: "streak",
  },
  milestone: {
    title: "Foguinho",
    body: "{n} dias seguidos! Estás firme, continua assim 🔥",
    url: "/",
    category: "streak",
  },
};

export function getStreakMessage(
  type: StreakNotificationType,
  days: number,
): StreakMessage {
  const message = MESSAGES[type];
  if (!message) throw new Error(`Unknown streak notification type: ${type}`);
  return {
    ...message,
    body: message.body.replaceAll("{n}", String(days)),
  };
}
