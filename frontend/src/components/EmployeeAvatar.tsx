import { useState } from "react";
export default function EmployeeAvatar({
  id,
  name,
  demo = false,
  className = "restore-avatar",
}: {
  id: string;
  name: string | null;
  demo?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`${className} employee-photo`} title={name || "Employee"}>
      {!demo && !failed ? (
        <img
          src={`/api/employees/${encodeURIComponent(id)}/photo`}
          alt={name || "Employee"}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        name
          ?.split(" ")
          .map((n) => n[0])
          .slice(0, 2)
          .join("") || "?"
      )}
    </span>
  );
}
