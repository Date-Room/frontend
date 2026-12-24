import { Navigate, useLocation } from "react-router-dom";

/** The World page is part of Growth now; old links keep their country. */
export function WorldRedirect() {
  return <Navigate to={{ pathname: "/admin/growth", search: useLocation().search }} replace />;
}
