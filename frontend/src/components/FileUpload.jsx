
import { useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import axios from "axios";
import { useDataset } from "../context/DatasetContext";

// Select a file, configure its row/column import, then load it into the workspace.
function FileUpload({
  setLoading,
  setError
}) {

  const uploadingRef =
    useRef(false);

  const [selectedFile, setSelectedFile] =
    useState(null);

  const [showConfig, setShowConfig] =
    useState(false);

  const [loadType, setLoadType] =
    useState("full");

  const [startRow, setStartRow] =
    useState("");

  const [endRow, setEndRow] =
    useState("");

  const [sampleSize, setSampleSize] =
    useState(5000);

  const [columns, setColumns] =
    useState([]);

  const [selectedColumns, setSelectedColumns] =
    useState([]);

  const {
    setRawDataset, setCleanDataset, setActiveDatasetType} = useDataset();

  // =========================
  // FILE SELECT
  // =========================

  // Request the uploaded file's headers so the user can choose columns.
  const onDrop = async(
    acceptedFiles
  ) => {

    if (
      !acceptedFiles ||
      acceptedFiles.length === 0
    ) {
      return;
    }

    const file =
      acceptedFiles[0];

    setSelectedFile(file);
    setError("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await axios.post("http://localhost:5000/upload/headers", formData);
      setColumns(res.data.columns);
      setSelectedColumns(res.data.columns);
      setShowConfig(true);
    } catch (error) {
      setSelectedFile(null);
      setError(
        error.response?.data?.message ||
        error.message ||
        "Could not read the selected file."
      );
    }

  };

  // =========================
  // UPLOAD
  // =========================

  // Submit the configured upload and synchronize the shared dataset context.
  const uploadDataset =
    async () => {

      if (
        uploadingRef.current
      ) return;

      uploadingRef.current = true;

      try {

        setLoading(true);

        setError("");

        const formData =
          new FormData();

        formData.append(
          "file",
          selectedFile
        );

        formData.append(
          "loadType",
          loadType
        );

        formData.append(
          "startRow",
          startRow
        );

        formData.append(
          "endRow",
          endRow
        );

        formData.append(
          "sampleSize",
          sampleSize
        );

        formData.append(
          "selectedColumns",
            JSON.stringify(selectedColumns)
        );

        const res = await axios.post("http://localhost:5000/upload", formData);
        const data = res.data;

        const optimizedData = {
          _id: data._id,
          name: data.name,
          rows: data.rows,
          columns: data.columns,
          statistics: data.statistics,
          dataTypes: data.dataTypes,
          missingValues: data.missingValues,
          preview: data.preview
        };

        setRawDataset(optimizedData);
        setCleanDataset(optimizedData);
        setActiveDatasetType("raw");
        setShowConfig(false);

      } catch (err) {

        console.log(err);

        setError(

          err.response?.data?.message ||

          err.message ||

          "Upload failed"

        );

      } finally {

        setLoading(false);

        uploadingRef.current = false;

      }

    };

  // =========================
  // DROPZONE
  // =========================

  const {
    getRootProps,
    getInputProps
  } = useDropzone({
    onDrop,
    multiple: false
  });

  // =========================
  // JSX
  // =========================

  return (

    <>

      {/* DROPZONE */}

      <div
        {...getRootProps()}
        className="
          border-2
          border-dashed
          border-slate-700
          p-10
          rounded-2xl
          text-center
          cursor-pointer
          hover:border-blue-500
          transition
        "
      >

        <input
          {...getInputProps()}
        />

        <p className="
          text-slate-400
          text-lg
        ">
          Drag & Drop CSV /
          XLS / XLSX / TXT / PDF
          File Here
        </p>

        <p className="
          text-slate-500
          text-sm
          mt-2
        ">
          Supported:
          CSV, XLS, XLSX, TXT, PDF
        </p>

      </div>

      {/* CONFIG MODAL */}

      {
        showConfig && (

          <div className="
            fixed
            inset-0
            bg-black/70
            flex
            items-center
            justify-center
            z-50
          ">

            <div className="
              bg-slate-900
              p-6
              rounded-2xl
              w-[450px]
              border
              border-slate-700
              space-y-4
            ">

              <h2 className="
                text-xl
                font-bold
                text-white
              ">
                Upload Configuration
              </h2>

              {/* LOAD TYPE */}

              <div>

                <label className="block mb-2">
                  Load Type
                </label>

                <select
                  value={loadType}
                  onChange={(e) =>
                    setLoadType(
                      e.target.value
                    )
                  }
                  className="
                    w-full
                    bg-slate-800
                    p-2
                    rounded
                  "
                >

                  <option value="full">
                    Full Dataset
                  </option>

                  <option value="range">
                    Row Range
                  </option>

                  <option value="sample">
                    Random Sample
                  </option>

                </select>

              </div>

              {/* RANGE */}

              {
                loadType === "range" && (

                  <div className="
                    grid
                    grid-cols-2
                    gap-3
                  ">

                    <input
                      type="number"
                      placeholder="Start Row"
                      value={startRow}
                      onChange={(e) =>
                        setStartRow(
                          e.target.value
                        )
                      }
                      className="
                        bg-slate-800
                        p-2
                        rounded
                      "
                    />

                    <input
                      type="number"
                      placeholder="End Row"
                      value={endRow}
                      onChange={(e) =>
                        setEndRow(
                          e.target.value
                        )
                      }
                      className="
                        bg-slate-800
                        p-2
                        rounded
                      "
                    />

                  </div>

                )
              }

              {/* SAMPLE */}

              {
                loadType === "sample" && (

                  <input
                    type="number"
                    placeholder="Sample Size"
                    value={sampleSize}
                    onChange={(e) =>
                      setSampleSize(
                        e.target.value
                      )
                    }
                    className="
                      w-full
                      bg-slate-800
                      p-2
                      rounded
                    "
                  />

                )
              }
            {/* COLUMN SELECTION */}

<div>

  <label className="block mb-2">
    Select Columns
  </label>

  <div className="
    max-h-48
    overflow-auto
    bg-slate-800
    p-3
    rounded
    space-y-2
  ">

    {columns.map(col => (

      <label
        key={col}
        className="
          flex
          items-center
          gap-2
        "
      >

        <input
          type="checkbox"

          checked={
            selectedColumns.includes(col)
          }

          onChange={(e) => {

            if (e.target.checked) {

              setSelectedColumns(prev => [
                ...prev,
                col
              ]);

            } else {

              setSelectedColumns(prev =>
                prev.filter(c => c !== col)
              );

            }

          }}
        />

        {col}

      </label>

    ))}

  </div>

</div>
              {/* BUTTONS */}

              <div className="
                flex
                justify-end
                gap-3
              ">

                <button
                  onClick={() =>
                    setShowConfig(false)
                  }
                  className="
                    bg-slate-700
                    px-4
                    py-2
                    rounded
                  "
                >
                  Cancel
                </button>

                <button
                  onClick={uploadDataset}
                  className="
                    bg-blue-600
                    px-4
                    py-2
                    rounded
                  "
                >
                  Load Dataset
                </button>

              </div>

            </div>

          </div>

        )
      }

    </>

  );

}

export default FileUpload;
