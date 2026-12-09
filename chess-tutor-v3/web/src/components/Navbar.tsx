import { NavLink } from "react-router-dom";

const LINKS = [
  { to: "/", label: "Analysis" },
  { to: "/puzzles", label: "Puzzles" },
];

/** v1's navbar: slate-200 bar, links turn slate-400 with white text on hover. */
export default function Navbar() {
  return (
    <nav aria-label="Main" className="mb-4 rounded bg-slate-200 p-2 shadow">
      <ul className="flex gap-2 p-1">
        {LINKS.map(({ to, label }) => (
          <li key={to}>
            <NavLink
              to={to}
              end
              className={({ isActive }) =>
                `block rounded px-3 py-2 font-medium transition-colors duration-200 hover:bg-slate-400 hover:text-white ${
                  isActive ? "bg-white text-ink shadow-sm" : "text-slate-800"
                }`
              }
            >
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
