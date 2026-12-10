"use client";

import clsx from "clsx";
import { useState } from "react";
import { User, UserX, Pencil, Trash2, Eye, StickyNote } from "lucide-react";
import {
  absenceLabel,
  isAdultAbsentToday,
  isAdultOnLeave,
  isAdultInRoom,
  isActiveStudent,
  isStudentPresent,
  ratioBadge,
  roomGroup,
  sameId,
  translateType,
} from "@/lib/salas/logic";
import type { Adult, Day, Room, Shift, StaffType, Student } from "@/lib/salas/types";

const badgeClasses: Record<"success" | "warning" | "danger", string> = {
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-danger/10 text-danger",
};

const GROUP_COLOR = { lk: "var(--color-lime)", k: "var(--color-primary)", j: "var(--color-teal)" } as const;

export default function RoomCard({
  room,
  students,
  adults,
  staffTypes,
  day,
  shift,
  onEdit,
  onDelete,
  onViewStudents,
}: {
  room: Room;
  students: Student[];
  adults: Adult[];
  staffTypes: StaffType[];
  day: Day;
  shift: Shift;
  onEdit?: (room: Room) => void;
  onDelete?: (room: Room) => void;
  onViewStudents?: (room: Room) => void;
}) {
  // Matriculados na turma (qualquer turno) e, entre eles, os presentes no turno escolhido.
  const enrolled = students.filter((s) => sameId(s.roomId, room.id) && isActiveStudent(s));
  const roomStudents = enrolled.filter((s) => isStudentPresent(s, day, shift));
  const roomAdults = adults.filter((a) => isAdultInRoom(a, room.id, day, shift));
  // Quem está afastado aparece na sala, mas não conta na proporção.
  const counting = roomAdults.filter((a) => !isAdultOnLeave(a)).length;
  const ratio = counting > 0 ? roomStudents.length / counting : roomStudents.length;
  const tone = ratioBadge(ratio);
  const group = roomGroup(room);
  // Observações abertas (clique no nome de quem tem observação).
  const [openNotes, setOpenNotes] = useState<Set<string>>(new Set());
  const toggleNote = (id: string) =>
    setOpenNotes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="relative overflow-hidden bg-surface-lowest border border-black/5 rounded-2xl p-5 shadow-premium-soft transition duration-200 hover:shadow-premium-hover motion-safe:hover:-translate-y-px">
      {/* Faixa de cor do grupo: Little Kids (limão), Kids (verde) e Junior (verde-azulado). */}
      {group && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{ background: GROUP_COLOR[group] }}
        />
      )}
      <div className="flex items-start justify-between gap-3 border-b border-surface-medium pb-3 mb-3">
        <div className="min-w-0">
          <h3 className="text-lg font-headline font-bold text-primary flex items-center gap-1.5 truncate">
            {onEdit ? (
              <button
                type="button"
                onClick={() => onEdit(room)}
                title="Editar sala"
                className="flex items-center gap-1.5 truncate hover:text-primary-high"
              >
                <span className="truncate">{room.name}</span>
                <Pencil className="w-3.5 h-3.5 text-secondary/50 shrink-0" aria-hidden="true" />
              </button>
            ) : (
              room.name
            )}
          </h3>
          <div className="flex items-center gap-2 mt-0.5">
            <span
              className="text-xs text-secondary"
              title="Alunos da turma (sem contar quem saiu) e, entre eles, quantos estão no turno escolhido"
            >
              <strong className="text-primary">{enrolled.length}</strong> alunos
              {roomStudents.length !== enrolled.length && <> · {roomStudents.length} no turno</>}
            </span>
            {onViewStudents && (
              <button
                type="button"
                onClick={() => onViewStudents(room)}
                title="Ver alunos da turma (manhã, tarde e almoço do dia)"
                className="inline-flex items-center gap-1 bg-primary text-white px-2.5 py-1 rounded-md text-[11px] font-bold hover:bg-primary-high"
              >
                <Eye className="w-3 h-3" aria-hidden="true" /> Ver Alunos
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(room)}
                title="Excluir sala"
                className="text-secondary/70 hover:text-danger inline-flex items-center gap-1 text-[11px]"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" /> Excluir
              </button>
            )}
          </div>
        </div>
        <span className={clsx("px-2.5 py-1 rounded-xl text-xs font-bold shrink-0", badgeClasses[tone])}>
          {ratio.toFixed(1)}:1
        </span>
      </div>

      <div className="flex flex-col gap-2">
        {roomAdults.length > 0 ? (
          roomAdults.map((a) => {
            const asn = (a.assignments || []).find((x) => sameId(x.roomId, room.id));
            const absent = isAdultAbsentToday(a);
            const note = (a.notes ?? "").trim();
            const noteOpen = openNotes.has(String(a.id));
            return (
              <div
                key={String(a.id)}
                className={clsx("flex items-center gap-2.5 text-sm", absent && "opacity-60")}
              >
                {absent ? (
                  <UserX className="w-4 h-4 text-danger shrink-0" aria-hidden="true" />
                ) : (
                  <User className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                )}
                <div className="flex flex-col gap-0.5 min-w-0">
                  {note ? (
                    <button
                      type="button"
                      onClick={() => toggleNote(String(a.id))}
                      aria-expanded={noteOpen}
                      title={noteOpen ? "Ocultar observação" : "Ver observação"}
                      className="flex items-center gap-1 text-left font-bold text-primary truncate hover:text-primary-high"
                    >
                      <span className="truncate">
                        {a.name}
                        {absent && <span className="font-normal text-danger"> ({absenceLabel(a)})</span>}
                      </span>
                      <StickyNote
                        className={clsx("w-3.5 h-3.5 shrink-0", noteOpen ? "text-primary" : "text-warning")}
                        aria-hidden="true"
                      />
                    </button>
                  ) : (
                    <strong className="text-primary truncate">
                      {a.name}
                      {absent && <span className="font-normal text-danger"> ({absenceLabel(a)})</span>}
                    </strong>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="bg-primary/5 text-primary px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide">
                      {translateType(staffTypes, a.type)}
                    </span>
                    <span className="text-[11px] text-secondary">
                      {asn?.start ?? "00:00"} - {asn?.end ?? "00:00"}
                    </span>
                  </div>
                  {note && noteOpen && (
                    <p className="mt-1 whitespace-pre-line rounded-md bg-warning/10 px-2 py-1.5 text-xs text-primary">{note}</p>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <p className="text-xs text-secondary italic mt-1">Sem cobertura no turno</p>
        )}
      </div>
    </div>
  );
}
