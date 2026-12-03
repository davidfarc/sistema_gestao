import { redirect } from "next/navigation";

/** As Matrículas mudaram para Novos alunos (03/12). */
export default function OldMatriculasPage() {
  redirect("/novos-alunos/matriculas");
}
