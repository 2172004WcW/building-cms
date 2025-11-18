import React, { useState, useEffect } from 'react';
import { Row, Col, Card, Form, Button, Spinner, Alert, Table, Badge } from 'react-bootstrap';
import { FaBalanceScale } from 'react-icons/fa';
import callApi from '../../apis/handleApi';

const formatCurrency = (val) =>
    new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val || 0);

function TaxPayableReport() {
    const [month, setMonth] = useState(new Date().getMonth() + 1);
    const [year, setYear] = useState(new Date().getFullYear());
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [report, setReport] = useState(null);

    const handleFetchReport = async (e) => {
        if (e) e.preventDefault();
        setLoading(true);
        setError(null);
        setReport(null);

        try {
            const response = await callApi(`/taxes/report/comprehensive?month=${month}&year=${year}`);
            console.log('Tax Payable Report Response:', response);
            
            // axiosClient đã tự động unwrap response.data
            const data = response?.data || response;
            console.log('Tax Payable Report Data:', data);

            if (!data || typeof data !== 'object') {
                setError('Dữ liệu trả về không đúng định dạng.');
                return;
            }

            setReport(data);
        } catch (err) {
            console.error('Error fetching tax payable report:', err);
            const errMsg = err?.message || err?.error || 'Không thể tải báo cáo thuế.';
            setError(errMsg);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        handleFetchReport();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div>
            {/* Bộ lọc */}
            <Card className="mb-4">
                <Card.Body>
                    <Form onSubmit={handleFetchReport} className="d-flex align-items-end gap-3">
                        <Form.Group controlId="reportMonth">
                            <Form.Label>Tháng</Form.Label>
                            <Form.Control
                                type="number"
                                value={month}
                                min="1"
                                max="12"
                                disabled={loading}
                                onChange={(e) => setMonth(e.target.value)}
                            />
                        </Form.Group>

                        <Form.Group controlId="reportYear">
                            <Form.Label>Năm</Form.Label>
                            <Form.Control
                                type="number"
                                value={year}
                                min="2020"
                                max="2100"
                                disabled={loading}
                                onChange={(e) => setYear(e.target.value)}
                            />
                        </Form.Group>

                        <Button variant="primary" type="submit" disabled={loading} style={{ height: '38px' }}>
                            {loading ? <Spinner animation="border" size="sm" /> : 'Xem Báo Cáo'}
                        </Button>
                    </Form>
                </Card.Body>
            </Card>

            {/* Errors */}
            {error && <Alert variant="danger">{error}</Alert>}

            {!report && !loading && (
                <Alert variant="secondary">Hãy chọn kỳ báo cáo và bấm "Xem Báo Cáo".</Alert>
            )}

            {loading && (
                <div className="text-center">
                    <Spinner animation="border" /> <p>Đang tải báo cáo...</p>
                </div>
            )}

            {/* Report */}
            {report && (
                <div>
                    <h4 className="mb-3">
                        Báo cáo Thuế Phải Nộp Nhà Nước - Tháng {report.month}/{report.year}
                    </h4>

                    <Row className="g-4 mb-4">
                        {/* VAT Card */}
                        <Col md={6}>
                            <Card className="stat-card border-primary border-2">
                                <Card.Header className="bg-primary text-white">
                                    <h6 className="mb-0">📊 Báo cáo VAT (GTGT)</h6>
                                </Card.Header>
                                <Card.Body>
                                    <Row className="g-3">
                                        <Col xs={6}>
                                            <div className="text-muted small">VAT Đầu ra</div>
                                            <div className="fw-bold text-success">
                                                {formatCurrency(report.vatReport?.output || 0)}
                                            </div>
                                        </Col>

                                        <Col xs={6}>
                                            <div className="text-muted small">VAT Đầu vào</div>
                                            <div className="fw-bold text-info">
                                                {formatCurrency(report.vatReport?.input || 0)}
                                            </div>
                                        </Col>

                                        <Col xs={12}>
                                            <hr />
                                            <div className="d-flex justify-content-between">
                                                <div className="fw-bold">
                                                    {(report.vatReport?.net || 0) < 0
                                                        ? 'VAT Được Hoàn'
                                                        : 'VAT Phải Nộp'}
                                                </div>

                                                <div
                                                    className={`fs-4 fw-bold ${
                                                        (report.vatReport?.net || 0) < 0
                                                            ? 'text-success'
                                                            : 'text-danger'
                                                    }`}
                                                >
                                                    {formatCurrency(report.vatReport?.net || 0)}
                                                </div>
                                            </div>
                                        </Col>
                                    </Row>
                                </Card.Body>
                            </Card>
                        </Col>

                        {/* Withholding Tax */}
                        <Col md={6}>
                            <Card className="stat-card border-warning border-2">
                                <Card.Header className="bg-warning text-dark">
                                    <h6 className="mb-0">📋 Báo cáo Thuế Thu Hộ (Khoán)</h6>
                                </Card.Header>
                                <Card.Body>
                                    <div className="text-muted small mb-2">Tổng thuế thu hộ phải nộp</div>
                                    <div className="fs-3 fw-bold text-warning">
                                        {formatCurrency(report.withholdingTaxReport?.total || 0)}
                                    </div>
                                    <small className="text-muted d-block mt-2">(VAT_RENTAL + PIT_RENTAL)</small>
                                </Card.Body>
                            </Card>
                        </Col>

                        {/* Final Summary - Chỉ hiển thị VAT Net (không cộng với Thuế Thu Hộ) */}
                        <Col md={12}>
                            <Card
                                className={`stat-card text-white ${
                                    (report.vatReport?.net || 0) >= 0 ? 'bg-danger' : 'bg-success'
                                }`}
                            >
                                <Card.Body>
                                    <div className="d-flex justify-content-between mb-2">
                                        <div className="fw-bold">
                                            Trạng thái VAT Ròng (NET)
                                        </div>
                                        <FaBalanceScale size={24} className="opacity-75" />
                                    </div>

                                    <div className="fs-2 fw-bold mt-2">
                                        {formatCurrency(report.vatReport?.net || 0)}
                                    </div>

                                    <small className="text-white-50 d-block mt-2">
                                        {(report.vatReport?.net || 0) >= 0
                                            ? 'Số tiền VAT phải nộp cho nhà nước (VAT Đầu ra - VAT Đầu vào)'
                                            : 'Số tiền VAT được hoàn/khấu trừ từ nhà nước'}
                                    </small>
                                </Card.Body>
                            </Card>
                        </Col>
                    </Row>

                    {/* Chi tiết VAT + Thu Hộ */}
                    {report.outputDetails && report.inputDetails && (
                        <Card className="mb-4">
                            <Card.Header className="bg-primary text-white">
                                <h5 className="mb-0">📊 Chi tiết Báo cáo Thuế (VAT & Thu Hộ)</h5>
                            </Card.Header>
                            <Card.Body>
                                <Table striped bordered hover responsive>
                                    <thead>
                                        <tr>
                                            <th>Loại Thuế</th>
                                            <th>Mã</th>
                                            <th className="text-end">Số Tiền</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {/* Output */}
                                        <tr className="table-light">
                                            <td colSpan={3} className="fw-bold">
                                                1. Tổng Thuế Đầu Ra (OUTPUT) & Thu Hộ
                                            </td>
                                        </tr>

                                        {report.outputDetails.map(
                                            (tax, idx) =>
                                                tax.amount > 0 && (
                                                    <tr key={`out-${idx}`}>
                                                        <td>
                                                            <Badge
                                                                bg={
                                                                    tax.code.includes('RENTAL')
                                                                        ? 'warning'
                                                                        : 'success'
                                                                }
                                                                text={
                                                                    tax.code.includes('RENTAL')
                                                                        ? 'dark'
                                                                        : 'white'
                                                                }
                                                            >
                                                                {tax.type}
                                                            </Badge>
                                                        </td>
                                                        <td>
                                                            <code>{tax.code}</code>
                                                        </td>
                                                        <td className="text-end fw-bold">
                                                            {formatCurrency(tax.amount)}
                                                        </td>
                                                    </tr>
                                                )
                                        )}

                                        {/* Input */}
                                        <tr className="table-light">
                                            <td colSpan={3} className="fw-bold">
                                                2. Tổng Thuế Đầu Vào (INPUT)
                                            </td>
                                        </tr>

                                        {report.inputDetails.map(
                                            (tax, idx) =>
                                                tax.amount > 0 && (
                                                    <tr key={`in-${idx}`}>
                                                        <td>
                                                            <Badge bg="info">{tax.type}</Badge>
                                                        </td>
                                                        <td>
                                                            <code>{tax.code}</code>
                                                        </td>
                                                        <td className="text-end fw-bold">
                                                            {formatCurrency(tax.amount)}
                                                        </td>
                                                    </tr>
                                                )
                                        )}
                                    </tbody>

                                    <tfoot>
                                        <tr className="table-light">
                                            <th colSpan="2">TỔNG CỘNG ĐẦU VÀO (INPUT)</th>
                                            <th className="text-end">{formatCurrency(report.vatReport?.input || 0)}</th>
                                        </tr>

                                        <tr className="table-light">
                                            <th colSpan="2">TỔNG CỘNG ĐẦU RA & THU HỘ</th>
                                            <th className="text-end">
                                                {formatCurrency(
                                                    (report.vatReport?.output || 0) +
                                                        (report.withholdingTaxReport?.total || 0)
                                                )}
                                            </th>
                                        </tr>
                                    </tfoot>
                                </Table>

                                <Alert variant="warning" className="mt-3 mb-0">
                                    <strong>Lưu ý:</strong> Thuế thu hộ (VAT_RENTAL + PIT_RENTAL) không thể bù
                                    trừ với VAT_INPUT.
                                </Alert>
                            </Card.Body>
                        </Card>
                    )}
                </div>
            )}
        </div>
    );
}

export default TaxPayableReport;
