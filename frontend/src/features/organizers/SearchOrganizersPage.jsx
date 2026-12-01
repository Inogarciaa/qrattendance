import { useEffect, useMemo, useState } from "react";
import DataTable from "../../components/ui/DataTable";
import Field from "../../components/ui/Field";
import PageHeader from "../../components/ui/PageHeader";
import Avatar from "../../components/ui/Avatar";
import { fetchOrganizers } from "../../lib/api";

export default function SearchOrganizersPage() {
  const [query, setQuery] = useState("");
  const [organizers, setOrganizers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchOrganizers()
      .then((data) => {
        if (!active) return;
        setOrganizers(data.organizers || []);
      })
      .catch((err) => {
        if (!active) return;
        setOrganizers([]);
        setError(err.message || "Could not load organizers.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const results = useMemo(() => {
    const needle = query.toLowerCase().trim();
    if (!needle) return organizers;
    return organizers.filter(
      (o) =>
        String(o.full_name || "").toLowerCase().includes(needle) ||
        String(o.school_id || "").toLowerCase().includes(needle) ||
        String(o.program?.name || "").toLowerCase().includes(needle) ||
        String(o.program?.code || "").toLowerCase().includes(needle)
    );
  }, [query, organizers]);

  const columns = ["Organizer", "ID", "Department"];

  const rows = results.map((organizer) => {
    const nameCell = (
      <span
        className="who"
        key={organizer.id}
        style={{ fontWeight: 600, color: "var(--mu-dark, #1e293b)" }}
      >
        <Avatar name={organizer.full_name} photoUrl={organizer.photo_url} />
        {organizer.full_name}
      </span>
    );
    return [
      nameCell,
      organizer.school_id || "—",
      organizer.program
        ? `${organizer.program.code} — ${organizer.program.name}`
        : "—",
    ];
  });

  return (
    <>
      <PageHeader
        title="Organizers"
        description="View and search event organizers (gatekeepers)."
      />

      <div className="card">
        <div className="gf">
          <Field id="query" label="Name, ID number, or department">
            <input
              id="query"
              type="text"
              placeholder="Enter name, id number, or department"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </Field>
        </div>
        {error && (
          <p style={{ margin: "12px 0 0", color: "#dc2626", fontSize: 13 }} role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="card">
        {loading ? (
          <p style={{ margin: 0, color: "var(--mu)" }}>Loading organizers…</p>
        ) : (
          <>
            <p style={{ margin: "0 0 14px", color: "var(--mu)", fontSize: 13 }}>
              {results.length} organizer{results.length === 1 ? "" : "s"} found
            </p>
            <DataTable
              columns={columns}
              rows={rows}
              emptyMessage="No organizers match your search."
            />
          </>
        )}
      </div>
    </>
  );
}
