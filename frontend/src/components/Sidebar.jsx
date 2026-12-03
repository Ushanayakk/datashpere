import {
  FaDatabase,
  FaChartBar,
  FaBroom,
  FaChartLine,
  FaCog,
  FaFolder,
  FaProjectDiagram,
} from "react-icons/fa";

import {
  useNavigate,
  useLocation,
} from "react-router-dom";

// Central list of routes displayed in the main navigation.
const menuItems = [
  {
    name: "Dashboard",
    icon: <FaDatabase />,
    path: "/",
  },

  {
    name: "Dataset Overview",
    icon: <FaChartLine />,
    path: "/overview",
  },

  {
    name: "Visualization",
    icon: <FaChartBar />,
    path: "/visualization",
  },

  {
    name: "Cleaning",
    icon: <FaBroom />,
    path: "/cleaning",
  },

  {
    name: "Pipelines & ETL",
    icon: <FaProjectDiagram />,
    path: "/integrations",
  },

  {
    name: "Saved Data",
    icon: <FaFolder />,
    path: "/saved-data",
  },

  {
  name: "Recently Opened",
  path: "/recent"
  },
  
  {
    name: "Settings",
    icon: <FaCog />,
    path: "/settings",
  },
];

// Render navigation links and highlight the current route.
function Sidebar({ onNavigate }) {

  const navigate =
    useNavigate();

  const location =
    useLocation();

  return (

    <div className="w-64 fixed left-0 top-0 h-screen bg-slate-900 border-r border-slate-800 p-5 overflow-hidden flex flex-col">

      {/* LOGO */}

      <h1 className="text-2xl font-bold mb-10 text-blue-400">

        DataSphere

      </h1>

      {/* MENU */}

      <div className="space-y-3">

        {menuItems.map(
          (
            item,
            index
          ) => (

            <div
              key={index}
              onClick={() => {

  if (onNavigate) {

    onNavigate(item.path);

  } else {

    navigate(item.path);

  }

}}
              className={`flex items-center gap-3 p-3 rounded-xl cursor-pointer transition

              ${
                location.pathname ===
                item.path
                  ? "bg-blue-500 text-white"
                  : "hover:bg-slate-800"
              }
              `}
            >

              <span>

                {item.icon}

              </span>

              <span>

                {item.name}

              </span>

            </div>

          )
        )}

      </div>

    </div>

  );
}

export default Sidebar;