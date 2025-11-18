import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import callApi from '../../../apis/handleApi';
import { useAuth } from '../../../context/AuthContext';

const VoteForm = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [vote, setVote] = useState({
    Title: '',
    StartDate: '',
    EndDate: '',
    CreatedBy: user?.fullName || user?.email || ''
  });

  useEffect(() => {
    if (id) {
      fetchVote();
    }
  }, [id]);

  const fetchVote = async () => {
    try {
      setLoading(true);
      const response = await callApi(`/votes/${id}`);
      setVote({
        Title: response.Title || '',
        StartDate: response.StartDate ? new Date(response.StartDate).toISOString().split('T')[0] : '',
        EndDate: response.EndDate ? new Date(response.EndDate).toISOString().split('T')[0] : '',
        CreatedBy: response.CreatedBy || user?.fullName || user?.email || ''
      });
    } catch (error) {
      console.error('Error fetching vote:', error);
      toast.error('Không tìm thấy biểu quyết');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setVote(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!vote.Title.trim()) {
      toast.error('Vui lòng nhập tiêu đề biểu quyết');
      return;
    }
    
    if (!vote.StartDate || !vote.EndDate) {
      toast.error('Vui lòng nhập đầy đủ ngày bắt đầu và ngày kết thúc');
      return;
    }
    
    if (new Date(vote.StartDate) > new Date(vote.EndDate)) {
      toast.error('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc');
      return;
    }

    try {
      setLoading(true);
      if (id) {
        await callApi(`/votes/${id}`, vote, 'put');
        toast.success('Cập nhật biểu quyết thành công!');
      } else {
        await callApi('/votes', vote, 'post');
        toast.success('Tạo biểu quyết thành công!');
      }
      navigate('/media-consulting/votes');
    } catch (error) {
      console.error('Error saving vote:', error);
      toast.error('Không thể lưu biểu quyết');
    } finally {
      setLoading(false);
    }
  };

  if (loading && id) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '400px' }}>
        <div className="spinner-border" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="container-fluid">
      <div className="card shadow-sm">
        <div className="card-header bg-primary text-white">
          <h3 className="card-title mb-0">
            <i className="fas fa-vote-yea me-2"></i>
            {id ? 'Cập nhật Biểu quyết' : 'Tạo Biểu quyết Mới'}
          </h3>
        </div>
        <div className="card-body">
          <form onSubmit={handleSubmit}>
            <div className="mb-3">
              <label className="form-label">Tiêu đề biểu quyết <span className="text-danger">*</span></label>
              <input
                type="text"
                name="Title"
                className="form-control"
                placeholder="Nhập tiêu đề biểu quyết"
                value={vote.Title}
                onChange={handleChange}
                required
              />
            </div>

            <div className="row">
              <div className="col-md-6 mb-3">
                <label className="form-label">Ngày bắt đầu <span className="text-danger">*</span></label>
                <input
                  type="date"
                  name="StartDate"
                  className="form-control"
                  value={vote.StartDate}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="col-md-6 mb-3">
                <label className="form-label">Ngày kết thúc <span className="text-danger">*</span></label>
                <input
                  type="date"
                  name="EndDate"
                  className="form-control"
                  value={vote.EndDate}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="mb-3">
              <label className="form-label">Người tạo</label>
              <input
                type="text"
                name="CreatedBy"
                className="form-control"
                value={vote.CreatedBy}
                onChange={handleChange}
                placeholder="Tên người tạo"
              />
            </div>

            <div className="d-flex justify-content-end gap-2">
              <Link to="/media-consulting/votes" className="btn btn-secondary">
                <i className="fas fa-times me-1"></i> Hủy
              </Link>
              <button type="submit" className="btn btn-success" disabled={loading}>
                {loading ? (
                  <>
                    <span className="spinner-border spinner-border-sm me-1"></span>
                    Đang lưu...
                  </>
                ) : (
                  <>
                    <i className="fas fa-save me-1"></i>
                    {id ? 'Cập nhật' : 'Tạo mới'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default VoteForm;

