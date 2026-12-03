import DashboardLayout from "../components/DashboardLayout";
import ChartWidget from "../components/ChartWidget";
import { useDataset } from "../context/DatasetContext";

// Display the datasets selected for side-by-side chart comparison.
function ComparisonPage() {
  const { comparisonDatasets, removeDatasetFromComparison } = useDataset();

  return (
    <DashboardLayout>
      <h1 className="text-2xl font-bold text-white mb-6">Compare Datasets</h1>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {comparisonDatasets.map((ds) => (
          <div key={ds._id} className="h-[400px]">
            <ChartWidget 
              dataset={ds} 
              onRemove={() => removeDatasetFromComparison(ds._id)} 
            />
          </div>
        ))}
      </div>
    </DashboardLayout>
  );
}