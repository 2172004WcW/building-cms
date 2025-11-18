import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Link } from 'react-router-dom';
import callApi from '../../apis/handleApi';
import { FaPlus, FaPen, FaTrash } from 'react-icons/fa';
import PageHeader from '../../components/layout/PageHeader';
import './BidManagement.css';

const BidManagement = () => {
  const { currentUser, logout } = useAuth();
  const [bids, setBids] = useState([]);
  const [contractors, setContractors] = useState([]);
  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    id: '',
    tenderId: '',
    contractorId: '',
    bidAmount: '',
    bidDate: '',
    technicalScore: '',
    financialScore: '',
    status: 'pending'
  });
  const [isEditing, setIsEditing] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const statusOptions = [
    { value: 'pending', label: 'Đang xét duyệt' },
    { value: 'approved', label: 'Đã chấp nhận' },
    { value: 'rejected', label: 'Từ chối' }
  ];

  useEffect(() => {
    fetchBids();
    fetchContractors();
    fetchTenders();
  }, []);

  const fetchBids = async () => {
    setLoading(true);
    try {
      const response = await callApi('/bids');
      setBids(response);
      setError('');
    } catch (err) {
      setError('Không thể tải dữ liệu hồ sơ dự thầu. Vui lòng thử lại sau.');
      console.error('Error fetching bids:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchContractors = async () => {
    try {
      const response = await callApi('/contractors');
      setContractors(response);
    } catch (err) {
      console.error('Error fetching contractors:', err);
    }
  };

  const fetchTenders = async () => {
    try {
      const response = await callApi('/tenders');
      setTenders(response);
    } catch (err) {
      console.error('Error fetching tenders:', err);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (isEditing) {
        await callApi(`/bids/${formData.id}`, formData, 'put');
      } else {
        await callApi('/bids', formData, 'post');
      }
      resetForm();
      fetchBids();
      setShowForm(false);
    } catch (err) {
      setError(
        isEditing
          ? 'Không thể cập nhật hồ sơ dự thầu. Vui lòng thử lại.'
          : 'Không thể tạo hồ sơ dự thầu mới. Vui lòng thử lại.'
      );
      console.error('Error submitting bid:', err);
    }
  };

  const handleEdit = (bid) => {
    setFormData({
      id: bid.id,
      tenderId: bid.tenderId,
      contractorId: bid.contractorId,
      bidAmount: bid.bidAmount,
      bidDate: bid.bidDate,
      technicalScore: bid.technicalScore,
      financialScore: bid.financialScore,
      status: bid.status
    });
    setIsEditing(true);
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa hồ sơ dự thầu này không?')) {
      try {
        await callApi(`/bids/${id}`, null, 'delete');
        fetchBids();
      } catch (err) {
        setError('Không thể xóa hồ sơ dự thầu. Vui lòng thử lại.');
        console.error('Error deleting bid:', err);
      }
    }
  };

  const resetForm = () => {
    setFormData({
      id: '',
      tenderId: '',
      contractorId: '',
      bidAmount: '',
      bidDate: '',
      technicalScore: '',
      financialScore: '',
      status: 'pending'
    });
    setIsEditing(false);
  };

  const getStatusLabel = (status) => {
    const statusObj = statusOptions.find(option => option.value === status);
    return statusObj ? statusObj.label : status;
  };

  const getContractorName = (contractorId) => {
    const contractor = contractors.find(c => c.id === parseInt(contractorId));
    return contractor ? contractor.name : 'N/A';
  };

  const getTenderName = (tenderId) => {
    const tender = tenders.find(t => t.id === parseInt(tenderId));
    return tender ? tender.name : 'N/A';
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '60vh' }}>
        <div className="loading-spinner"></div>
      </div>
    );
  }

  return (
    <div className="bid-management-content">
      <PageHeader
        title="Quản lý hồ sơ dự thầu"
        buttonText="Thêm hồ sơ dự thầu mới"
        onButtonClick={() => {
          resetForm();
          setShowForm(!showForm);
        }}
      />

      {error && <div className="alert alert-danger" role="alert">{error}</div>}

      {showForm && (
        <div className="bid-form-container">
          <h2>{isEditing ? 'Cập nhật hồ sơ dự thầu' : 'Thêm hồ sơ dự thầu mới'}</h2>
          <form onSubmit={handleSubmit} className="bid-form">
            <div className="form-group">
              <label htmlFor="tenderId">Gói thầu</label>
              <select
                id="tenderId"
                name="tenderId"
                value={formData.tenderId}
                onChange={handleChange}
                required
              >
                <option value="">-- Chọn gói thầu --</option>
                {tenders.map(tender => (
                  <option key={tender.id} value={tender.id}>
                    {tender.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="contractorId">Nhà thầu</label>
              <select
                id="contractorId"
                name="contractorId"
                value={formData.contractorId}
                onChange={handleChange}
                required
              >
                <option value="">-- Chọn nhà thầu --</option>
                {contractors.map(contractor => (
                  <option key={contractor.id} value={contractor.id}>
                    {contractor.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="bidAmount">Giá dự thầu (VNĐ)</label>
                <input
                  type="number"
                  id="bidAmount"
                  name="bidAmount"
                  value={formData.bidAmount}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="bidDate">Ngày nộp</label>
                <input
                  type="date"
                  id="bidDate"
                  name="bidDate"
                  value={formData.bidDate}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="technicalScore">Điểm kỹ thuật</label>
                <input
                  type="number"
                  id="technicalScore"
                  name="technicalScore"
                  value={formData.technicalScore}
                  onChange={handleChange}
                  min="0"
                  max="100"
                />
              </div>

              <div className="form-group">
                <label htmlFor="financialScore">Điểm tài chính</label>
                <input
                  type="number"
                  id="financialScore"
                  name="financialScore"
                  value={formData.financialScore}
                  onChange={handleChange}
                  min="0"
                  max="100"
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="status">Trạng thái</label>
              <select
                id="status"
                name="status"
                value={formData.status}
                onChange={handleChange}
                required
              >
                {statusOptions.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-buttons">
              <button type="submit" className="btn-primary">
                {isEditing ? 'Cập nhật' : 'Thêm mới'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
              >
                Hủy
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bid-list-container">
        <h2>Danh sách hồ sơ dự thầu</h2>
        {bids.length === 0 ? (
          <div className="no-data">Không có hồ sơ dự thầu nào</div>
        ) : (
          <table className="bid-table">
            <thead>
              <tr>
                <th>Gói thầu</th>
                <th>Nhà thầu</th>
                <th>Giá dự thầu (VNĐ)</th>
                <th>Ngày nộp</th>
                <th>Điểm kỹ thuật</th>
                <th>Điểm tài chính</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {bids.map(bid => (
                <tr key={bid.id}>
                  <td>{getTenderName(bid.tenderId)}</td>
                  <td>{getContractorName(bid.contractorId)}</td>
                  <td>{bid.bidAmount?.toLocaleString()}</td>
                  <td>{bid.bidDate}</td>
                  <td>{bid.technicalScore}</td>
                  <td>{bid.financialScore}</td>
                  <td>
                    <span className={`status-badge ${bid.status}`}>
                      {getStatusLabel(bid.status)}
                    </span>
                  </td>
                  <td className="actions">
                    <button
                      className="btn-edit"
                      onClick={() => handleEdit(bid)}
                      title="Chỉnh sửa"
                    >
                      <FaPen />
                    </button>
                    <button
                      className="btn-delete"
                      onClick={() => handleDelete(bid.id)}
                      title="Xóa"
                    >
                      <FaTrash />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default BidManagement;
