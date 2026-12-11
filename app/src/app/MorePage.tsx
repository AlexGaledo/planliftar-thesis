/** Everything outside the main journey: live map, settings, how it works. */
import { Link } from "react-router-dom";
import { useSettings } from "@/stores/settings";
import { NavIcon, type NavIconName } from "./NavIcon";
import styles from "./MorePage.module.css";

const LINKS: { to: string; label: string; hint: string; icon: NavIconName }[] = [
  { to: "/map", label: "Live map", hint: "Follow the phone on a laptop screen", icon: "map" },
  { to: "/settings", label: "Settings", hint: "Units, connection, your data", icon: "settings" },
  { to: "/learn", label: "How it works", hint: "The models and measurements behind it", icon: "learn" },
];

export function MorePage() {
  const demoMode = useSettings((s) => s.demoMode);
  return (
    <div className="page page-narrow">
      <h1>More</h1>
      <ul className={styles.list}>
        {LINKS.map((l) => (
          <li key={l.to}>
            <Link to={l.to}>
              <span className={styles.icon}>
                <NavIcon name={l.icon} />
              </span>
              <span>
                <strong>{l.label}</strong>
                <span className="small muted">{l.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {demoMode && <p className="notice notice-warn small">Demo mode is on: uploads return a sample plan.</p>}
    </div>
  );
}
