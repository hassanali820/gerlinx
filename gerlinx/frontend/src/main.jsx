import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import MockCheckout from "./pages/MockCheckout.jsx";
import AdminApp from "./pages/admin/AdminApp.jsx";
import "./index.css";

const path = window.location.pathname;
const Page = path === "/mock-checkout" ? MockCheckout : path.startsWith("/admin") ? AdminApp : App;
createRoot(document.getElementById("root")).render(<Page />);
