import React, { useState, useEffect } from "react";
import axios from "axios";
import { isAuthFailure } from "../auth";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";

// Helper function to format packing values for the dropdown label
const formatPackingLabel = (value, unit) => {
  if (!value || !unit) return "Select Packing";

  const numericValue = parseFloat(value);
  const mainUnitVal = Math.floor(numericValue);
  const subUnitVal = Math.round((numericValue - mainUnitVal) * 1000);

  const unitLabels = {
    kg: { main: "kg", sub: "gm" },
    litre: { main: "ltr", sub: "ml" },
  };

  const labels = unitLabels[unit] || { main: "", sub: "" };
  return `${mainUnitVal} ${labels.main} ${subUnitVal} ${labels.sub}`;
};

const numberToWords = (num) => {
  // Apply Math.round() to the number first based on the requirement
  const roundedNum = Math.round(num);

  if (roundedNum === 0) return "Zero Only";

  const units = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
  ];
  const teens = [
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  // Helper function to convert a number (0-999) to words
  const convertHundreds = (n) => {
    let result = "";
    if (n >= 100) {
      result += units[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n >= 10) {
      if (n >= 10 && n <= 19) {
        result += teens[n - 10] + " ";
        n = 0; // Handled
      } else {
        result += tens[Math.floor(n / 10)] + " ";
        n %= 10;
      }
    }
    if (n > 0) {
      result += units[n] + " ";
    }
    return result.trim();
  };

  let words = "";
  let currentNum = roundedNum; // Use the rounded number for conversion

  const segments = [];
  segments.push(currentNum % 1000); // Last three digits
  currentNum = Math.floor(currentNum / 1000);

  while (currentNum > 0) {
    segments.push(currentNum % 100); // Groups of two digits
    currentNum = Math.floor(currentNum / 100);
  }

  const indianScales = ["", "Thousand", "Lakh", "Crore", "Arab"];

  for (let i = 0; i < segments.length; i++) {
    const segmentValue = segments[i];
    if (segmentValue > 0) {
      words =
        convertHundreds(segmentValue) + " " + indianScales[i] + " " + words;
    }
  }

  words = words.trim();
  return words + " Only";
};

function toDateInputValue(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return String(dateValue).slice(0, 10);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function BillFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [vendors, setVendors] = useState([]);
  const [products, setProducts] = useState([]);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceError, setInvoiceError] = useState("");
  const [loadingBill, setLoadingBill] = useState(isEdit);
  const [form, setForm] = useState({
    vendorId: "",
    date: "",
    invoiceNo: "",
    transportName: "",
    vehicleNo: "",
    lrNo: "",
    outsideGujarat: false,
    products: [
      { productId: "", packing: "", qty: 1, rate: 0, discount: 0, amount: 0 },
    ],
  });
  const navigate = useNavigate();

  // Calculate totals - these will automatically re-calculate when `form.products` changes
  const total = form.products.reduce((sum, p) => sum + p.amount, 0);
  const cgst = form.outsideGujarat ? 0 : total * 0.09;
  const sgst = form.outsideGujarat ? 0 : total * 0.09;
  const igst = form.outsideGujarat ? total * 0.18 : 0;
  const grandTotal = total + cgst + sgst + igst;

  // Fetch vendors, products, and next invoice number
  useEffect(() => {
    axios.get("/vendors").then((res) => setVendors(res.data));
    axios.get("/products").then((res) => setProducts(res.data));
  }, []);

  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;
    setLoadingBill(true);
    axios
      .get(`/bills/${id}`)
      .then((res) => {
        if (cancelled) return;
        const bill = res.data;
        const numericInvoice = bill.invoiceNo
          ? bill.invoiceNo.split("-").pop()
          : "";
        setInvoiceNumber(numericInvoice);
        setForm({
          vendorId: bill.vendorId?._id || bill.vendorId || "",
          date: toDateInputValue(bill.date),
          invoiceNo: numericInvoice,
          transportName: bill.transportName || "",
          vehicleNo: bill.vehicleNo || "",
          lrNo: bill.lrNo || "",
          outsideGujarat: Boolean(bill.igst),
          products:
            bill.products?.length > 0
              ? bill.products.map((p) => ({
                  productId: p.productId?._id || p.productId || "",
                  packing: p.packing || "",
                  qty: p.qty ?? 1,
                  rate: p.rate ?? 0,
                  discount: p.discount ?? 0,
                  amount: p.amount ?? 0,
                }))
              : [
                  {
                    productId: "",
                    packing: "",
                    qty: 1,
                    rate: 0,
                    discount: 0,
                    amount: 0,
                  },
                ],
        });
      })
      .catch((error) => {
        if (!isAuthFailure(error)) {
          toast.error("Could not load this bill for editing.");
          navigate("/");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBill(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, isEdit, navigate]);

  useEffect(() => {
    if (isEdit) return;
    // Fetch next invoice number when date changes
    let date = new Date();
    if (form.date) {
      date = form.date;
    }
    axios.get(`/next-invoice-no?date=${date}`).then((res) => {
      const inv = res.data.invoiceNo;
      // Only show the number part (after last dash)
      setInvoiceNumber(inv.split("-")[2] || "");
      setForm((f) => ({ ...f, invoiceNo: inv.split("-")[2] || "" }));
    });
  }, [form.date, isEdit]);

  // Removed the problematic useEffect for amount calculation
  // The amount will now be calculated directly in handleProductChange

  const handleProductChange = (index, field, value) => {
    const updatedProducts = form.products.map((p, i) => {
      if (i === index) {
        let newValue = value;
        if (field === "qty" || field === "rate" || field === "discount") {
          newValue = parseFloat(value) || 0;
        }

        let updatedProduct = { ...p, [field]: newValue };

        // If product ID changes, update packing options and reset packing
        if (field === "productId") {
          const selectedProduct = products.find(
            (prod) => prod._id === newValue
          );
          updatedProduct = {
            ...updatedProduct,
            rate: 0,
            qty: 1, // Reset quantity when product changes
            discount: 0, // Reset discount when product changes
            packing: "", // Reset packing when product changes
            packingOptions: selectedProduct ? selectedProduct.packings : [],
          };
        }
        if (field === "packing") {
          const selectedProduct = products.find(
            (prod) => prod._id === p.productId
          );
          const currentPacking = selectedProduct
            ? selectedProduct.packings.find((p) => p.value === newValue)
            : "";
          updatedProduct.packing = currentPacking.value || "";
          updatedProduct.rate = parseFloat(currentPacking.rate) || "";
        }
        // console.log(updatedProduct);
        // Recalculate amount immediately after relevant fields change
        const currentQty = field === "qty" ? newValue : updatedProduct.qty;
        const currentRate = field === "rate" ? newValue : updatedProduct.rate;
        const currentDiscount =
          field === "discount" ? newValue : updatedProduct.discount;

        const amount = currentQty * currentRate - currentDiscount;
        updatedProduct.amount = isNaN(amount) ? 0 : amount;

        return updatedProduct;
      }
      return p;
    });
    setForm({ ...form, products: updatedProducts });
  };

  const addProductRow = () => {
    if (form.products.length >= 10) {
      toast.error("You can only add up to 10 products.");
      return;
    }
    setForm({
      ...form,
      products: [
        ...form.products,
        { productId: "", packing: "", qty: 1, rate: 0, discount: 0, amount: 0 },
      ],
    });
  };

  const removeProductRow = (index) => {
    setForm({
      ...form,
      products: form.products.filter((_, i) => i !== index),
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setInvoiceError("");
    try {
      const payload = {
        ...form,
        invoiceNo: invoiceNumber,
        grandTotal,
        total,
        cgst,
        sgst,
        igst,
      };
      if (isEdit) {
        await axios.put(`/bills/${id}`, payload);
        toast.success("Bill updated successfully!");
      } else {
        await axios.post("/bills", payload);
        toast.success("Bill generated successfully!");
      }
      navigate("/");
    } catch (error) {
      if (error.response && error.response.status === 409) {
        setInvoiceError(
          error.response.data.message ||
            "Invoice number already exists for this financial year."
        );
      } else if (!isAuthFailure(error)) {
        toast.error(
          isEdit
            ? "Error updating bill. Please check your inputs."
            : "Error generating bill. Please check your inputs."
        );
      }
      console.error("Error:", error);
    }
  };

  // Handler to prevent number input fields from changing value on scroll
  const preventScrollChange = (e) => {
    e.target.blur(); // Remove focus to prevent further changes
    e.preventDefault(); // Prevent default scroll behavior
  };

  return (
    <div className="bill-form-container">
      <h2>{isEdit ? "Edit Bill" : "Generate Bill"}</h2>
      {loadingBill ? (
        <p>Loading bill...</p>
      ) : (
      <form onSubmit={handleSubmit} className="bill-form">
        <div className="form-field">
          <label htmlFor="vendor">Vendor:</label>
          <select
            id="vendor"
            value={form.vendorId}
            onChange={(e) => setForm({ ...form, vendorId: e.target.value })}
            required
          >
            <option value="">Select Vendor</option>
            {vendors.map((vendor) => (
              <option key={vendor._id} value={vendor._id}>
                {vendor.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-horizontal-container">
          <div className="flex-vertical-container">
            <div className="form-field">
              <label htmlFor="date">Date:</label>
              <input
                id="date"
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
              />
            </div>
            <div className="form-field">
              <label htmlFor="lrNo">LR No:</label>
              <input
                id="lrNo"
                type="text"
                placeholder="LR No"
                value={form.lrNo}
                onChange={(e) => setForm({ ...form, lrNo: e.target.value })}
              />
            </div>
          </div>

          <div className="flex-vertical-container">
            <div className="form-field">
              <label htmlFor="transportName">Transport Name:</label>
              <input
                id="transportName"
                type="text"
                placeholder="Transport Name"
                value={form.transportName}
                onChange={(e) =>
                  setForm({ ...form, transportName: e.target.value })
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="vehicleNo">Vehicle No:</label>
              <input
                id="vehicleNo"
                type="text"
                placeholder="Vehicle No"
                value={form.vehicleNo}
                onChange={(e) =>
                  setForm({ ...form, vehicleNo: e.target.value })
                }
              />
            </div>
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="invoiceNo">Invoice Number:</label>
          <input
            id="invoiceNo"
            type="number"
            min="1"
            value={invoiceNumber}
            onChange={(e) => {
              setInvoiceNumber(e.target.value);
              setForm((f) => ({ ...f, invoiceNo: e.target.value }));
              if (invoiceError) setInvoiceError("");
            }}
            required
            aria-invalid={Boolean(invoiceError)}
            style={invoiceError ? { borderColor: "#e74c3c" } : undefined}
          />
          {invoiceError && (
            <div className="field-error" style={{ color: "#e74c3c", marginTop: "0.4rem" }}>
              {invoiceError}
            </div>
          )}
        </div>

        <h3>Products</h3>
        {/* Adjusted to display headers for the product rows */}
        <div className="product-row header-row">
          <div>Select Product</div>
          <div>Select Packing</div>
          <div>Quantity</div>
          <div>Rate</div>
          <div>Discount (Rs)</div>
          <div>Amount</div>
          {form.products.length > 1 && <div className="remove-col"></div>}{" "}
          {/* Placeholder for remove button column */}
        </div>

        {form.products.map((p, idx) => {
          const selectedProduct = products.find(
            (prod) => prod._id === p.productId
          );
          const packingOptions = selectedProduct
            ? selectedProduct.packings
            : [];
          return (
            <div key={idx} className="product-row">
              <select
                value={p.productId}
                onChange={(e) =>
                  handleProductChange(idx, "productId", e.target.value)
                }
                required
              >
                <option value="">Select Product</option>
                {products.map((product) => (
                  <option key={product._id} value={product._id}>
                    {product.name}
                  </option>
                ))}
              </select>

              <select
                value={p.packing}
                onChange={(e) =>
                  handleProductChange(idx, "packing", e.target.value)
                }
                required
                disabled={!p.productId || packingOptions.length === 0}
              >
                <option value="">Select Packing</option>
                {packingOptions.map((packingVal, i) => (
                  <option key={i} value={packingVal.value}>
                    {formatPackingLabel(
                      packingVal.value,
                      selectedProduct?.unit
                    )}
                  </option>
                ))}
              </select>

              <input
                type="number"
                min="1"
                value={p.qty}
                onChange={(e) =>
                  handleProductChange(idx, "qty", e.target.value)
                }
                onWheel={preventScrollChange}
                placeholder="Qty"
                required
              />
              <input
                type="number"
                min="0"
                value={p.rate}
                onChange={(e) =>
                  handleProductChange(idx, "rate", e.target.value)
                }
                onWheel={preventScrollChange}
                placeholder="Rate"
                required
              />
              <input
                type="number"
                min="0"
                value={p.discount}
                onChange={(e) =>
                  handleProductChange(idx, "discount", e.target.value)
                }
                onWheel={preventScrollChange}
                placeholder="Discount"
              />
              <input
                type="number"
                value={p.amount.toFixed(2)}
                onWheel={preventScrollChange}
                readOnly
                placeholder="Amount"
              />
              {form.products.length > 1 && (
                <button type="button" onClick={() => removeProductRow(idx)}>
                  -
                </button>
              )}
            </div>
          );
        })}
        <button type="button" onClick={addProductRow}>
          Add Product
        </button>
        <div>
          <label>
            <input
              type="checkbox"
              checked={form.outsideGujarat}
              onChange={(e) =>
                setForm({ ...form, outsideGujarat: e.target.checked })
              }
            />
            Is this bill for outside Gujarat?
          </label>
        </div>
        <div className="totals">
          {/* Using toFixed to ensure two decimal places are shown */}
          <div>Total: {total.toFixed(2)}</div>
          <div>CGST (9%): {cgst.toFixed(2)}</div>
          <div>SGST (9%): {sgst.toFixed(2)}</div>
          <div>IGST (18%): {igst.toFixed(2)}</div>
          <div>Grand Total: {grandTotal.toFixed(2)}</div>
          <div>Amount in Words: {numberToWords(grandTotal)}</div>
        </div>
        {invoiceError && (
          <div
            className="field-error"
            style={{ color: "#e74c3c", fontWeight: 600 }}
          >
            {invoiceError}
          </div>
        )}
        <button type="submit">{isEdit ? "Update Bill" : "Generate Bill"}</button>
      </form>
      )}
    </div>
  );
}

export default BillFormPage;
