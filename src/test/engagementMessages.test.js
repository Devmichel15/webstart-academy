import { describe, expect, it } from "vitest";
import { selectEngagementMessage } from "../../supabase/functions/_shared/engagementMessages.ts";

const variables = {
  nome: "Mia",
  colega: "Rui",
  dias_foguinho: 9,
  aula_de_hoje: "Introdução ao HTML",
  dias_parado: 2,
  curso: "HTML",
  exercicio: "Estrutura semântica",
};

describe("mensagens de engagement push", () => {
  it("personaliza título e corpo e alterna a variante consecutiva", () => {
    const first = selectEngagementMessage("exercise_activity", variables, null, () => 0);
    const next = selectEngagementMessage(
      "exercise_activity",
      variables,
      first.variant,
      () => 0,
    );
    expect(first.title).toContain("Mia");
    expect(first.body).toContain("Rui");
    expect(first.body).toContain("Estrutura semântica");
    expect(next.variant).not.toBe(first.variant);
  });

  it("evolui o tom da mensagem de foguinho perdido com os dias de ausência", () => {
    const early = selectEngagementMessage(
      "streak_lost",
      { ...variables, dias_parado: 2 },
      null,
      () => 0,
    );
    const later = selectEngagementMessage(
      "streak_lost",
      { ...variables, dias_parado: 12 },
      null,
      () => 0,
    );
    expect(early.variant).toContain("gentle");
    expect(later.variant).toContain("welcome");
    expect(later.body).toContain("12 dias");
  });
});
