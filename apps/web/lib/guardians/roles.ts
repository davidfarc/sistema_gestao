/** Papéis de um responsável para um aluno (vários ao mesmo tempo). */
export const ROLES = [
  "pai",
  "mae",
  "legal",
  "financeiro",
  "pedagogico",
] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABEL: Record<Role, string> = {
  pai: "Pai",
  mae: "Mãe",
  legal: "Responsável legal",
  financeiro: "Financeiro",
  pedagogico: "Pedagógico",
};
