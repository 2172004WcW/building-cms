// File: client/src/screens/tax/components/InvoiceTaxCalculator.jsx
// Component Tính thuế cho Hóa đơn
// NÂNG CẤP: Hiển thị chi tiết kết quả tính thuế bao gồm tóm tắt và chi tiết giao dịch.


import React, { useState, useEffect } from 'react';
import { Row, Col, Card, Form, Button, Spinner, Alert, ListGroup, Badge, Table } from 'react-bootstrap';
import { FaFileInvoice, FaCheckCircle, FaInfoCircle } from 'react-icons/fa';
import callApi from '../../apis/handleApi';

const formatCurrency = (val) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val || 0);

function InvoiceTaxCalculator() {
    const [invoices, setInvoices] = useState([]);
    const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
    const [loading, setLoading] = useState(false);
    const [loadingInvoices, setLoadingInvoices] = useState(true);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
  
    // Tải danh sách hóa đơn
    useEffect(() => {
        const loadInvoices = async () => {
            try {
                setLoadingInvoices(true);
                setError(null);
                
                const response = await callApi('/invoices');
                const invoiceData = response;

                if (!Array.isArray(invoiceData)) {
                    throw new Error("API /invoices không trả về một mảng (array)");
                }

                setInvoices(invoiceData); 
                
                if (invoiceData.length > 0) {
                    setSelectedInvoiceId(invoiceData[0].id);
                } else {
                    setError("Không tìm thấy hóa đơn nào.");
                }
            } catch (err) {
                setError(`Không thể tải danh sách hóa đơn: ${err.message}. Đảm bảo API /invoices đang chạy.`);
                setInvoices([]);
            } finally {
                setLoadingInvoices(false);
            }
        };
        
        loadInvoices();
    }, []);

    // Xử lý tính thuế
   async function handleSubmit(e) {
        e.preventDefault();
        if (!selectedInvoiceId) {
            setError('Vui lòng chọn một hóa đơn.');
            return;
        }

        setLoading(true);
        setError(null);
        setResult(null);

        try {
            // Gửi ID trên URL, không cần body
            // (url, data, method)
            const data = await callApi(
                `/taxes/calculate/invoice/${selectedInvoiceId}`, 
                null, 
                'POST'
            );
            
            setResult(data.data || data); // data.data vì API trả về { message, data }
        
        } catch (err) {
            // axiosClient của bạn đã tự xử lý lỗi, chỉ cần hiển thị err.message
            setError(`Lỗi khi tính thuế: ${err.message}`); 
        } finally {
            setLoading(false);
        }
    }

    return (
        <Row className="g-4">
            {/* Form Chọn Hóa Đơn */}
            <Col md={4}>
                <Card className="h-100">
                    <Card.Header as="h5" className="d-flex align-items-center">
                        <FaFileInvoice className="me-2" />
                        1. Kích hoạt Tính toán
                    </Card.Header>
                    <Card.Body>
                        <Form onSubmit={handleSubmit}>
                            <Form.Group className="mb-3" controlId="invoiceSelect">
                                <Form.Label>Chọn Hóa đơn</Form.Label>
                                {loadingInvoices ? <Spinner animation="border" size="sm" /> : (
                                    <Form.Select 
                                        value={selectedInvoiceId} 
                                        onChange={(e) => {
                                            setSelectedInvoiceId(e.target.value);
                                            setResult(null);
                                            setError(null);
                                        }}
                                        disabled={loading || invoices.length === 0}
                                    >
                                        <option key="default-invoice" value="">-- {invoices.length === 0 ? "Không có hóa đơn" : "Chọn hóa đơn"} --</option>
                                        {invoices.map(inv => (
                                            <option key={inv.id} value={inv.id}>
                                                {inv.invoiceNumber} - {formatCurrency(inv.totalAmount)}
                                            </option>
                                        ))}
                                    </Form.Select>
                                )}
                            </Form.Group>
                            
                            <Button 
                                variant="primary" 
                                type="submit" 
                                className="w-100"
                                disabled={loading || !selectedInvoiceId}
                            >
                                {loading ? <Spinner animation="border" size="sm" /> : 'Chạy Tính Thuế'}
                            </Button>
                        </Form>
                    </Card.Body>
                </Card>
            </Col>

            {/* Kết quả */}
            <Col md={8}>
                <Card className="h-100">
                    <Card.Header as="h5" className="d-flex align-items-center">
                        <FaCheckCircle className="me-2" />
                        2. Kết quả Tính Thuế
                    </Card.Header>
                    <Card.Body>
                        {error && <Alert variant="danger">{error}</Alert>}
                        
                        {!result && !loading && !error && <Alert variant="secondary">Hãy chọn hóa đơn và bấm "Chạy Tính Thuế".</Alert>}
                        {loading && <div className="text-center"><Spinner animation="border" /> <p>Đang xử lý...</p></div>}
                        
                        {result && (
                            <div>
                                <Alert variant="success" className="d-flex align-items-center">
                                    <FaCheckCircle className="me-2" size={20} />
                                    <div>
                                        Đã xử lý thành công <strong>{result.transactionsProcessed || 0}</strong> giao dịch cho Hóa đơn ID: <strong>{result.invoiceId}</strong>.
                                    </div>
                                </Alert>

                                <h6 className="mt-4 mb-3 d-flex align-items-center">
                                    <FaInfoCircle className="me-2" />
                                    Tóm tắt Thuế
                                </h6>
                                <ListGroup className="mb-3">
                                    {(!result.summary || result.summary.length === 0) && <ListGroup.Item variant="warning">Không phát sinh thuế.</ListGroup.Item>}
                                    
                                    {(result.summary || []).map(tax => (
                                        <ListGroup.Item key={tax.TaxTypeID} className="d-flex justify-content-between align-items-center">
                                            <div>
                                                <strong>{tax.TaxTypeName}</strong>
                                                <br/>
                                                <small>Tiền gốc: {formatCurrency(tax.TotalBaseAmount)}</small>
                                            </div>
                                            <Badge bg={tax.TaxDirection === 'INPUT' ? 'success' : 'danger'} pill>
                                                {formatCurrency(tax.TotalTaxAmount)}
                                            </Badge>
                                        </ListGroup.Item>
                                    ))}
                                </ListGroup>
                                
                                <h6>Chi tiết Giao dịch</h6>
                                <div className="table-responsive">
                                    <Table striped bordered hover size="sm">
                                        <thead>
                                            <tr>
                                                <th>GD ID</th>
                                                <th>Mô tả</th>
                                                <th>Loại Thuế</th>
                                                <th>Tiền Gốc</th>
                                                <th>Thuế suất</th>
                                                <th>Tiền Thuế</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(!result.details || result.details.length === 0) && (
                                                <tr>
                                                    <td colSpan={6} className="text-center text-muted">Không có chi tiết.</td>
                                                </tr>
                                            )}
                                            {(result.details || []).map((detail, i) => (
                                                <tr key={i}>
                                                    <td>{detail.TransactionID}</td>
                                                    <td>{detail.TransactionDescription}</td>
                                                    <td>
                                                        <Badge bg={detail.TaxDirection === 'INPUT' ? 'success' : 'danger'}>
                                                            {detail.TaxTypeName}
                                                        </Badge>
                                                    </td>
                                                    <td>{formatCurrency(detail.BaseAmount)}</td>
                                                    <td className="text-center">
                                                        {detail.IsExempt ? 'MIỄN THUẾ' : `${detail.AppliedRate || 0}%`}
                                                    </td>
                                                    <td className="fw-bold">{formatCurrency(detail.TaxAmount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </div>
                            </div>
                        )}
                    </Card.Body>
                </Card>
            </Col>
        </Row>
    );
}

export default InvoiceTaxCalculator;