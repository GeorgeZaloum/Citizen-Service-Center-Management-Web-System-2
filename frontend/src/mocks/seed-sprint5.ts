// Sprint 5 demo data of the mock server, mirroring seed_demo_feedback: the last paid IN_PROGRESS request
// of each department is completed (taken a few hours earlier), each completed request is rated, and two
// complaints exist: one against an employee (to the department's managers) and one against a department
// manager (to the System Administrator).
import type { MockComplaint, MockState } from "./db";

const SCORES: [number, number, string][] = [
  [5, 5, "خدمة سريعة وتعامل ممتاز."],
  [4, 3, ""],
  [3, 4, "تأخر بسيط في الرد."],
];

export function applySprint5Seed(state: MockState): void {
  const now = Date.now();
  const done = new Set<number>();
  state.requests
    .filter((request) => request.status === "IN_PROGRESS" && request.assigned_to)

    // The last one of each department, so the first stays for trying the decisions (UC-30 – UC-32).
    .reverse()
    .forEach((request) => {
      if (done.has(request.department_id)) return;
      done.add(request.department_id);
      const closedAt = new Date(now - (done.size + 1) * 86_400_000).toISOString();
      const takenAt = new Date(new Date(closedAt).getTime() - (4 + done.size * 3) * 3_600_000).toISOString();
      const taken = request.history.find((step) => step.to_status === "IN_PROGRESS");
      if (taken) taken.created_at = takenAt;
      request.history.push({
        from_status: "IN_PROGRESS",
        to_status: "COMPLETED",
        changed_by: request.assigned_to,
        note: "",
        created_at: closedAt,
      });
      request.status = "COMPLETED";
      request.closed_at = closedAt;
      request.appointment_at = new Date(now + 86_400_000).toISOString();
      request.appointment_notes = "إحضار الهوية الشخصية عند الاستلام.";
      const [service_score, employee_score, comment] = SCORES[(done.size - 1) % SCORES.length];
      state.ratings.push({
        id: done.size,
        request_id: request.id,
        citizen_id: request.citizen_id,
        employee_id: request.assigned_to ?? 0,
        service_id: request.service_id,
        service_score,
        employee_score,
        comment,
        created_at: closedAt,
      });
    });

  const open = state.requests.filter((request) => request.status === "IN_PROGRESS" && request.assigned_to);
  const complaint = (
    id: number,
    subject: MockComplaint["subject_type"],
    text: string,
  ): MockComplaint | null => {
    const request = open[id - 1];
    if (!request) return null;
    return {
      id,
      number: `CMP-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`,
      request_id: request.id,
      citizen_id: request.citizen_id,
      department_id: request.department_id,
      subject_type: subject,
      subject_user_id: subject === "EMPLOYEE" ? request.assigned_to : null,
      routed_to: subject === "EMPLOYEE" ? "DEPT_MANAGER" : "SYSTEM_ADMIN",
      text,
      status: "OPEN",
      action_taken: "",
      handled_by: null,
      created_at: new Date(now - 3_600_000 * id).toISOString(),
      closed_at: null,
    };
  };
  state.complaints = [
    complaint(1, "EMPLOYEE", "تأخر الموظف في الرد على طلبي أكثر من أسبوع رغم أن جميع المستندات كانت مكتملة."),
    complaint(
      2,
      "DEPT_MANAGER",
      "راجعت القسم أكثر من مرة ولم أحصل على أي توضيح من إدارة القسم بشأن تأخر طلبي.",
    ),
  ].filter((item): item is MockComplaint => item !== null);
}
