export type EngagementNotificationType =
  | "exercise_activity"
  | "streak_near_loss"
  | "streak_lost";

export interface EngagementMessage {
  variant: string;
  title: string;
  body: string;
  url: string;
}

interface Template extends EngagementMessage {
  minimumInactiveDays?: number;
  maximumInactiveDays?: number;
}

const MESSAGES: Record<EngagementNotificationType, Template[]> = {
  exercise_activity: [
    {
      variant: "exercise-peer-a",
      title: "{nome}, um colega concluiu um exercício",
      body: "{colega} concluiu {exercicio} em {curso}. Também podes avançar com o teu estudo.",
      url: "/cursos",
    },
    {
      variant: "exercise-peer-b",
      title: "Inspiração para hoje, {nome}",
      body: "{colega} terminou {exercicio} em {curso}. A tua próxima etapa está à espera.",
      url: "/cursos",
    },
    {
      variant: "exercise-peer-c",
      title: "{colega} concluiu um exercício",
      body: "{nome}, {exercicio} em {curso} já está feito por um colega. Continua ao teu ritmo.",
      url: "/cursos",
    },
  ],
  streak_near_loss: [
    {
      variant: "near-loss-a",
      title: "{nome}, o teu foguinho de {dias_foguinho} dias está em risco",
      body: "Já passou a tua hora de estudo. {aula_de_hoje} em {curso} espera por ti.",
      url: "/ofensiva",
    },
    {
      variant: "near-loss-b",
      title: "Ainda vais a tempo, {nome}",
      body: "Faz o próximo passo de {curso} para proteger o teu foguinho de {dias_foguinho} dias.",
      url: "/ofensiva",
    },
    {
      variant: "near-loss-c",
      title: "{nome}, reserva uns minutos para o teu foguinho",
      body: "{aula_de_hoje} continua à tua espera. Mantém os teus {dias_foguinho} dias.",
      url: "/ofensiva",
    },
  ],
  streak_lost: [
    {
      variant: "lost-gentle-a",
      minimumInactiveDays: 1,
      maximumInactiveDays: 3,
      title: "{nome}, ainda podes recomeçar",
      body: "Estás há {dias_parado} dias sem estudar. O teu próximo passo em {curso} continua à tua espera.",
      url: "/ofensiva",
    },
    {
      variant: "lost-gentle-b",
      minimumInactiveDays: 1,
      maximumInactiveDays: 3,
      title: "Um passo pequeno, {nome}",
      body: "{aula_de_hoje} é um bom ponto para voltares após {dias_parado} dias.",
      url: "/ofensiva",
    },
    {
      variant: "lost-motivation-a",
      minimumInactiveDays: 4,
      maximumInactiveDays: 7,
      title: "{nome}, recomeçar também é progresso",
      body: "Já passaram {dias_parado} dias. Retoma {curso} sem pressão, uma etapa de cada vez.",
      url: "/ofensiva",
    },
    {
      variant: "lost-motivation-b",
      minimumInactiveDays: 4,
      maximumInactiveDays: 7,
      title: "O teu caminho continua, {nome}",
      body: "{aula_de_hoje} está pronta quando quiseres voltar, mesmo depois de {dias_parado} dias.",
      url: "/ofensiva",
    },
    {
      variant: "lost-welcome-a",
      minimumInactiveDays: 8,
      title: "{nome}, será bom ter-te de volta",
      body: "Passaram {dias_parado} dias, mas podes retomar {curso} ao teu ritmo.",
      url: "/ofensiva",
    },
    {
      variant: "lost-welcome-b",
      minimumInactiveDays: 8,
      title: "A porta continua aberta, {nome}",
      body: "Quando quiseres, {aula_de_hoje} ajuda-te a regressar aos estudos.",
      url: "/ofensiva",
    },
  ],
};

function render(text: string, variables: Record<string, string | number>) {
  return text.replace(/\{([a-z_]+)\}/g, (_match, key: string) =>
    String(variables[key] ?? ""),
  ).replace(/\s+/g, " ").trim();
}

export function selectEngagementMessage(
  type: EngagementNotificationType,
  variables: Record<string, string | number>,
  previousVariant?: string | null,
  random: () => number = Math.random,
): EngagementMessage {
  const messages = MESSAGES[type];
  if (!messages) throw new Error(`Unknown engagement notification type: ${type}`);

  const daysInactive = Number(variables.dias_parado || 0);
  const eligible = messages.filter((message) =>
    (message.minimumInactiveDays === undefined ||
      daysInactive >= message.minimumInactiveDays) &&
    (message.maximumInactiveDays === undefined ||
      daysInactive <= message.maximumInactiveDays)
  );
  const alternatives = eligible.filter((message) => message.variant !== previousVariant);
  const candidates = alternatives.length ? alternatives : eligible;
  if (!candidates.length) throw new Error(`No message variants available for ${type}`);

  const sample = random();
  if (!Number.isFinite(sample)) throw new Error("random must return a finite number");
  const index = Math.min(
    Math.max(Math.floor(sample * candidates.length), 0),
    candidates.length - 1,
  );
  const selected = candidates[index];
  return {
    variant: selected.variant,
    title: render(selected.title, variables),
    body: render(selected.body, variables),
    url: selected.url,
  };
}
