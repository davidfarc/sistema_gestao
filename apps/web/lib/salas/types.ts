// Modelo de dados do RTDB `eccoprime-salas` (nó `escolasim_state`).
// Portado do app v2.7 (reference/salas/salas-live-v2.7.html). IDs são strings
// ou números no banco — comparar sempre via helpers de logic.ts.

export type Vila = "vila1" | "vila2";
export type Shift = "morning" | "afternoon";
export type Day = "segunda" | "terca" | "quarta" | "quinta" | "sexta";
export type Scenario = "real" | "simulated";

export interface Assignment {
  roomId?: string | number;
  start?: string; // "HH:MM"
  end?: string; // "HH:MM"
  days?: Day[];
}

export interface Absence {
  date?: string; // ISO "YYYY-MM-DD"
  reason?: string;
}

/**
 * Afastamento prolongado (licença maternidade, licença médica, férias…).
 * Diferente da falta do dia: vale de `from` até `until` (ou sem data de volta).
 */
export interface Leave {
  reason: string;
  from: string; // ISO "YYYY-MM-DD"
  until?: string; // ISO do dia do RETORNO; ausente = sem previsão
}

export interface Adult {
  id: string | number;
  name: string;
  type?: string; // id em staffTypes
  segmento?: Vila;
  assignments?: Assignment[];
  absences?: Absence[];
  leave?: Leave | null;
  /** Afastamentos já encerrados, para o relatório. */
  leaveHistory?: Leave[];
  /** Observação da gestão sobre a pessoa (aparece ao clicar no nome, no card da sala). */
  notes?: string;
}

export interface StudentSchedule {
  morning?: Day[];
  afternoon?: Day[];
}

export interface Student {
  id: string | number;
  name: string;
  age?: number;
  roomId?: string | number;
  schedule?: StudentSchedule;
  lunchDays?: Day[];
  segmento?: Vila;
  /** Ano letivo da matrícula no ActiveSoft (ex.: "2026"). */
  period?: string;
  /** Situação na turma segundo o ActiveSoft (ex.: "Cursando", "Aprovado"). */
  status?: string;
  /**
   * Fora da turma: transferido, cancelado ou não consta mais na lista do
   * ActiveSoft. Continua no cadastro (aparece riscado), mas não entra em
   * nenhuma contagem.
   */
  left?: boolean;
  /** Dia em que foi marcado como fora (ISO "YYYY-MM-DD"). */
  leftAt?: string;
  /**
   * Marcado como fora À MÃO (evasão avisada à escola, ainda ativo no
   * ActiveSoft). A importação do ActiveSoft não desfaz: só desmarcando na tela.
   */
  leftManual?: boolean;
  /**
   * Ainda não é aluno da turma: pré-matrícula ou lista de espera. Aparece na
   * lista com a etiqueta, mas não entra nas contagens.
   */
  pending?: boolean;
  /** Nome da turma do aluno no ActiveSoft, na última sincronização. */
  srcRoom?: string;
}

export interface Room {
  id: string | number;
  name: string;
  order?: number;
  segmento?: Vila;
}

export interface StaffType {
  id: string;
  label: string;
  short?: string;
}

// Rotina diária: nó `dailyRoutine` no escolasim_state, indexado por data ISO.
export interface DailyRoutine {
  absences?: (string | number)[];
  earlyDepartures?: (string | number)[];
  extraTime?: (string | number)[];
  studentNotes?: Record<string, string>;
  notes?: string;
}

// Busca Ativa: log de ações cumulativas por aluno (no escolasim_state).
export interface BuscaAtivaLog {
  step3?: boolean;
  step5?: boolean;
  step7?: boolean;
}

// Alerta gerado pela automação externa (nó separado `busca_ativa_alerts`).
export interface BuscaAtivaAlert {
  id: string | number;
  name: string;
  days: number;
  level: "red" | "orange" | "green";
  lastDate?: string;
}

export interface EscolaSimState {
  rooms: Room[];
  students: Student[];
  adults: Adult[];
  staffTypes: StaffType[];
  dailyRoutine: Record<string, DailyRoutine>;
  buscaAtivaLogs: Record<string, BuscaAtivaLog>;
  /** Ano letivo corrente segundo o ActiveSoft (gravado na sincronização). */
  activeYear?: string;
  /** Alunos de OUTROS anos letivos (ex.: matrículas de 2027), por ano. */
  yearStudents?: Record<string, Student[]>;
}
