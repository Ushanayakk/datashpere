
import Sidebar from "./Sidebar";
import Navbar from "./Navbar";

// Wrap a page with the shared navigation and top bar.
function DashboardLayout({ children, onNavigate }) {
  return (
    <div className="bg-slate-950 min-h-screen">
      <Sidebar onNavigate={onNavigate} />
      <div className="ml-64">
        <Navbar />
        {/* Header Badge */}
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
export default DashboardLayout;