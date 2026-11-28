import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const C = { submitted: '#10b981', pending: '#cbd5e1', overdue: '#f43f5e', primary: '#4f46e5' };
const tip = { contentStyle: { borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12, boxShadow: '0 10px 30px -10px rgba(15,23,42,.25)' } };
const short = (s, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const Empty = ({ children }) => <p className="py-16 text-center text-sm text-slate-500">{children}</p>;

/** Submitted vs pending submission RECORDS (a record is one student or one group). */
export function StatusDonut({ submitted, pending, overdue = 0 }) {
  const open = Math.max(0, pending - overdue);
  const data = [{ name: 'Submitted', value: submitted, fill: C.submitted }, { name: 'Pending', value: open, fill: C.pending }, { name: 'Overdue', value: overdue, fill: C.overdue }].filter((d) => d.value > 0);
  if (!submitted && !pending) return <Empty>No submissions to chart yet.</Empty>;
  return (
    <div className="h-64" role="img" aria-label={`${submitted} submitted, ${open} pending, ${overdue} overdue`}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={88} paddingAngle={2} stroke="none" isAnimationActive={false}>{data.map((d) => <Cell key={d.name} fill={d.fill} />)}</Pie>
          <Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function Stacked({ data, label }) {
  return (
    <div className="h-72" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -16, right: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval={0} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip {...tip} cursor={{ fill: '#f1f5f9' }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Submitted" stackId="a" fill={C.submitted} isAnimationActive={false} />
          <Bar dataKey="Pending" stackId="a" fill={C.pending} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Course-wise submitted vs pending records. */
export function CourseBars({ rows }) {
  if (!rows.length) return <Empty>No courses yet.</Empty>;
  return <Stacked label="Course-wise submissions" data={rows.map((c) => ({ name: c.code, Submitted: c.submitted, Pending: c.pending }))} />;
}
/** Assignment-wise submitted vs pending records. */
export function AssignmentBars({ rows }) {
  if (!rows.length) return <Empty>No assignments yet.</Empty>;
  return <Stacked label="Assignment-wise submissions" data={rows.map((a) => ({ name: short(a.title), Submitted: a.acknowledged, Pending: a.pending }))} />;
}
/** Percentage of assignments each group has acknowledged. */
export function GroupProgressBars({ rows }) {
  if (!rows.length) return <Empty>No groups yet.</Empty>;
  const data = rows.map((r) => ({ name: short(r.group_name, 16), 'Acknowledged (%)': r.progress_percent }));
  return (
    <div className="h-72" role="img" aria-label="Group-wise progress">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -16, right: 8 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="name" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval={0} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip {...tip} cursor={{ fill: '#f1f5f9' }} />
          <Bar dataKey="Acknowledged (%)" fill={C.primary} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
