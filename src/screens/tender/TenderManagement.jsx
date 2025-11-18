import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Link } from 'react-router-dom';
import callApi from '../../apis/handleApi';
import { FaPlus, FaPen, FaTrash, FaEye } from 'react-icons/fa';
import './TenderManagement.css';

const TenderManagement = () => {
  const { user } = useAuth();
  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    id: '',
    code: '',
    name: '',
    description: '',
    estimatedBudget: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    status: 'dang_mo_thau',
    documents: []
  });
  const [isEditing, setIsEditing] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const statusOptions = [
    { value: 'dang_mo_thau', label: 'ĐANG MỞ THẦU' },
    { value: 'da_dong_thau', label: 'ĐÃ ĐÓNG THẦU' },
    { value: 'da_hoan_thanh', label: 'ĐÃ HOÀN THÀNH' },
    { value: 'da_huy', label: 'ĐÃ HỦY' }
  ];

  useEffect(() => {
    fetchTenders();
  }, []);

  const fetchTenders = async () => {
    setLoading(true);
    try {
      const response = await callApi('/tenders');
      setTenders(response);
      setError('');
    } catch (err) {
      setError('Không thể tải dữ liệu gói thầu. Vui lòng thử lại sau.');
      console.error('Error fetching tenders:', err);
    } finally {
      setLoading(false);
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
    const payload = {
      ...formData,
      createdBy: user.id,
      createdAt: new Date().toISOString().split('T')[0],
      estimatedBudget: parseFloat(formData.estimatedBudget)
    };
    try {
      if (isEditing) {
        await callApi(`/tenders/${formData.id}`, payload, 'put');
      } else {
        await callApi('/tenders', payload, 'post');
      }
      resetForm();
      fetchTenders();
      setShowForm(false);
    } catch (err) {
      setError(isEditing
        ? 'Không thể cập nhật gói thầu. Vui lòng thử lại.'
        : 'Không thể tạo gói thầu mới. Vui lòng thử lại.');
      console.error('Error submitting tender:', err);
    }
  };

  const handleEdit = (tender) => {
    setFormData({
      id: tender.id,
      code: tender.code,
      name: tender.name,
      description: tender.description || '',
      estimatedBudget: tender.estimatedBudget,
      startDate: tender.startDate,
      endDate: tender.endDate,
      status: tender.status,
      documents: tender.documents || []
    });
    setIsEditing(true);
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (window.confirm('Bạn có chắc chắn muốn xóa gói thầu này không?')) {
      try {
        await callApi(`/tenders/${id}`, null, 'delete');
        fetchTenders();
      } catch (err) {
        setError('Không thể xóa gói thầu. Vui lòng thử lại.');
        console.error('Error deleting tender:', err);
      }
    }
  };

  const resetForm = () => {
    setFormData({
      id: '',
      code: '',
      name: '',
      description: '',
      estimatedBudget: '',
      startDate: new Date().toISOString().split('T')[0],
      endDate: '',
      status: 'dang_mo_thau',
      documents: []
    });
    setIsEditing(false);
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('vi-VN').format(date);
  };

  const getStatusLabel = (status) => {
    const statusObj = statusOptions.find(option => option.value === status);
    return statusObj ? statusObj.label : status;
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ height: '60vh' }}>
        <div className="loading-spinner"></div>
      </div>
    );
  }

  return (
    <div className="tender-management-content">
      <div className="page-header">
        <h1 className="page-title">Quản lý gói thầu</h1>
        <button className="btn btn-primary" onClick={() => {
          resetForm();
          setShowForm(!showForm);
        }}>
          <FaPlus /> Thêm gói thầu mới
        </button>
      </div>

      {error && <div className="alert alert-danger" role="alert">{error}</div>}

      {showForm && (
        <div className="tender-form-container">
          <h2>{isEditing ? 'Cập nhật gói thầu' : 'Tạo gói thầu mới'}</h2>
          <form onSubmit={handleSubmit} className="tender-form">
            <div className="form-group">
              <label htmlFor="code">Mã gói thầu</label>
              <input
                type="text"
                id="code"
                name="code"
                value={formData.code}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="name">Tên gói thầu</label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="description">Mô tả</label>
              <textarea
                id="description"
                name="description"
                value={formData.description}
                onChange={handleChange}
                rows="3"
              />
            </div>

            <div className="form-group">
              <label htmlFor="estimatedBudget">Ngân sách dự kiến (VND)</label>
              <input
                type="number"
                id="estimatedBudget"
                name="estimatedBudget"
                value={formData.estimatedBudget}
                onChange={handleChange}
                min="0"
                step="1000000"
                required
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="startDate">Ngày bắt đầu</label>
                <input
                  type="date"
                  id="startDate"
                  name="startDate"
                  value={formData.startDate}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="endDate">Ngày kết thúc</label>
                <input
                  type="date"
                  id="endDate"
                  name="endDate"
                  value={formData.endDate}
                  onChange={handleChange}
                  required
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
                {isEditing ? 'Cập nhật' : 'Tạo mới'}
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

      <div className="tender-list-container">
        <h2>Danh sách gói thầu</h2>
        {tenders.length === 0 ? (
          <div className="no-data">Không có gói thầu nào</div>
        ) : (
          <table className="tender-table">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Tên gói thầu</th>
                <th>Ngân sách</th>
                <th>Ngày bắt đầu</th>
                <th>Ngày kết thúc</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {tenders.map(tender => (
                <tr key={tender.id}>
                  <td>{tender.code}</td>
                  <td>{tender.name}</td>
                  <td>{formatCurrency(tender.estimatedBudget)}</td>
                  <td>{formatDate(tender.startDate)}</td>
                  <td>{formatDate(tender.endDate)}</td>
                  <td>
                    <span className={`status-badge ${tender.status}`}>
                      {getStatusLabel(tender.status)}
                    </span>
                  </td>
                  <td className="actions">
                    <button
                      className="btn-edit"
                      onClick={() => handleEdit(tender)}
                      title="Chỉnh sửa"
                    >
                      <FaPen />
                    </button>
                    <button
                      className="btn-delete"
                      onClick={() => handleDelete(tender.id)}
                      title="Xóa"
                    >
                      <FaTrash />
                    </button>
                    <Link
                      to={`/tender/bids?tenderId=${tender.id}`}
                      className="btn-view"
                      title="Xem hồ sơ dự thầu"
                    >
                      <FaEye />
                    </Link>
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

export default TenderManagement;
