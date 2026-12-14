// The jeweller app's sections, in the order agreed for the prototype.
import { IconBank, IconBook, IconHome, IconSeal, IconStore, IconTag } from "../components/icons";
import type { NavItem } from "../components/layout";

export const SECTIONS: (NavItem & { blurb: string })[] = [
  { id: "home", icon: <IconHome size={20} />, label: "Today", to: "/", blurb: "Today's rate and what needs attention" },
  { id: "customers", icon: <IconStore size={20} />, label: "Customers", to: "/customers", blurb: "Profiles, old gold exchange and gold loans" },
  { id: "stock", icon: <IconBook size={20} />, label: "Stock", to: "/stock", blurb: "Every gram in the shop, in and out" },
  { id: "huid", icon: <IconSeal size={20} />, label: "HUID", to: "/huid", blurb: "Hallmarked and non-hallmarked pieces" },
  { id: "out", icon: <IconTag size={20} />, label: "Gold out", to: "/gold-out", blurb: "Karigars, hallmarking centres, labs" },
  { id: "settings", icon: <IconBank size={20} />, label: "Settings", to: "/settings", blurb: "Rates, deductions, loan terms" },
];
