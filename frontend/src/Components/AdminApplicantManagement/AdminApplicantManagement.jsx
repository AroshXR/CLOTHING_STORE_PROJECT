import UIIcon from '../Layout/UIIcon';
import { API_BASE_URL as API_ORIGIN } from '../../config/api';
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import './AdminApplicantManagement.css';

const API_BASE_URL = API_ORIGIN;

export default function AdminApplicantManagement() {
  const navigate = useNavigate();
  const [applicants, setApplicants] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [messageById, setMessageById] = useState({});
  const [interviewForm, setInterviewForm] = useState({
    open: false,
    id: '',
    scheduledAt: '',
    mode: 'in-person',
    location: '',
    meetingLink: '',
    notes: ''
  });

  const fetchApplicants = async () => {
    try {
      setLoading(true);
      setError('');
      const params = {};
      if (statusFilter !== 'all') params.status = statusFilter;
      const res = await axios.get(`${API_BASE_URL}/applicant`, { params });
      setApplicants(res.data?.data || []);
    } catch (e) {
      console.error('Failed to load applicants:', e);
      setError('Failed to load applicants');
      setFeedback({
        type: 'error',
        message: 'Unable to load applicants. Please try again.'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApplicants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  // Optional real-time updates via Socket.IO with polling fallback
  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    let pollTimer = null;

    const setup = async () => {
      // Try dynamic import of socket.io-client
      try {
        const mod = await import('socket.io-client');
        if (cancelled) return;
        const io = mod.io || mod.default;
        if (!io) throw new Error('socket.io-client not available');
        const socket = io(API_BASE_URL || undefined, { transports: ['websocket'], reconnection: true, auth: { token: localStorage.getItem('token') } });

        const onChange = () => {
          // Re-fetch while keeping current filter
          fetchApplicants();
        };

        socket.on('connect', () => {
          // Optionally, do an initial sync
        });
        socket.on('applicant:created', onChange);
        socket.on('applicant:updated', onChange);
        socket.on('applicant:deleted', onChange);
        socket.on('applicant:status', onChange);
        socket.on('applicant:interview', onChange);

        cleanup = () => {
          try {
            socket.off('applicant:created', onChange);
            socket.off('applicant:updated', onChange);
            socket.off('applicant:deleted', onChange);
            socket.off('applicant:status', onChange);
            socket.off('applicant:interview', onChange);
            socket.disconnect();
          } catch (_) {}
        };
      } catch (e) {
        if (cancelled) return;
        // Fallback polling every 15s if socket unavailable
        pollTimer = setInterval(() => {
          fetchApplicants();
        }, 15000);
        cleanup = () => pollTimer && clearInterval(pollTimer);
      }
    };

    setup();
    return () => {
      cancelled = true;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const onApproveReject = async (id, status) => {
    try {
      setFeedback(null);
      const statusMessage = messageById[id] || '';
      await axios.patch(`${API_BASE_URL}/applicant/${id}/status`, { status, statusMessage });
      await fetchApplicants();
      setMessageById(prev => ({ ...prev, [id]: '' }));
      const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);
      const hasMessage = statusMessage.trim().length > 0;
      setFeedback({
        type: 'success',
        message: `${statusLabel} status saved.${hasMessage ? ' Your note was delivered as part of the notification.' : ''} The applicant now sees this in their account notifications.`
      });
    } catch (e) {
      console.error('Failed to update applicant status:', e);
      setFeedback({
        type: 'error',
        message: 'Failed to update status. Please try again.'
      });
    }
  };

  const openInterview = (app) => {
    const initial = app?.interview || {};
    setInterviewForm({
      open: true,
      id: app._id,
      scheduledAt: initial.scheduledAt ? new Date(initial.scheduledAt).toISOString().slice(0, 16) : '',
      mode: initial.mode || 'in-person',
      location: initial.location || '',
      meetingLink: initial.meetingLink || '',
      notes: initial.notes || ''
    });
  };

  const submitInterview = async () => {
    try {
      setFeedback(null);
      const payload = {
        scheduledAt: interviewForm.scheduledAt ? new Date(interviewForm.scheduledAt).toISOString() : '',
        mode: interviewForm.mode,
        location: interviewForm.mode === 'in-person' ? interviewForm.location : undefined,
        meetingLink: interviewForm.mode === 'online' ? interviewForm.meetingLink : undefined,
        notes: interviewForm.notes || undefined
      };
      await axios.post(`${API_BASE_URL}/applicant/${interviewForm.id}/schedule-interview`, payload);
      setInterviewForm(prev => ({ ...prev, open: false }));
      await fetchApplicants();
      setFeedback({
        type: 'success',
        message: 'Interview schedule saved. The applicant was notified in their account.'
      });
    } catch (e) {
      console.error('Failed to schedule interview:', e);
      setFeedback({
        type: 'error',
        message: 'Failed to schedule interview. Please try again.'
      });
    }
  };

  const rows = useMemo(() => applicants, [applicants]);

  return (
    <div className="admin-applicants">
      <div className="admin-applicants__header">
        <h1>Applicant Management</h1>
        <div className="header-nav-actions">
          <button
            type="button"
            className="header-nav-btn secondary"
            onClick={() => navigate(-1)}
          >
            <UIIcon className="bx bx-arrow-back"></UIIcon> Back
          </button>
          <button
            type="button"
            className="header-nav-btn primary"
            onClick={() => navigate('/admin-jobs')}
          >
            Next <UIIcon className="bx bx-arrow-forward"></UIIcon>
          </button>
        </div>
        <div className="admin-applicants__filters">
          <label>Status:&nbsp;</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <button onClick={fetchApplicants}>Refresh</button>
        </div>
      </div>

      {feedback && (
        <div className={`admin-applicants__feedback ${feedback.type}`}>
          <span>{feedback.message}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
          >
            <UIIcon className="bx bx-x"></UIIcon>
          </button>
        </div>
      )}

      {loading && <div className="admin-applicants__info">Loading...</div>}
      {error && <div className="admin-applicants__error">{error}</div>}

      {interviewForm.open && (
        <section className="inline-scheduler">
          <div className="inline-scheduler__header">
            <h3>Schedule Interview</h3>
            <button className="icon-btn" onClick={() => setInterviewForm(prev => ({ ...prev, open: false }))}>X</button>
          </div>
          <div className="inline-scheduler__body">
            <label>Date & Time</label>
            <input type="datetime-local" value={interviewForm.scheduledAt} onChange={(e) => setInterviewForm(prev => ({ ...prev, scheduledAt: e.target.value }))} />
            <label>Mode</label>
            <select value={interviewForm.mode} onChange={(e) => setInterviewForm(prev => ({ ...prev, mode: e.target.value }))}>
              <option value="in-person">In person</option>
              <option value="online">Online</option>
            </select>
            {interviewForm.mode === 'in-person' && (
              <>
                <label>Location</label>
                <input type="text" value={interviewForm.location} onChange={(e) => setInterviewForm(prev => ({ ...prev, location: e.target.value }))} />
              </>
            )}
            {interviewForm.mode === 'online' && (
              <>
                <label>Meeting Link</label>
                <input type="text" value={interviewForm.meetingLink} onChange={(e) => setInterviewForm(prev => ({ ...prev, meetingLink: e.target.value }))} />
              </>
            )}
            <label>Notes</label>
            <textarea value={interviewForm.notes} onChange={(e) => setInterviewForm(prev => ({ ...prev, notes: e.target.value }))} />
          </div>
          <div className="inline-scheduler__footer">
            <button className="btn" onClick={submitInterview}>Save</button>
            <button className="btn btn--ghost" onClick={() => setInterviewForm(prev => ({ ...prev, open: false }))}>Cancel</button>
          </div>
        </section>
      )}

      <div className="admin-applicants__table">
          <div className="table__head">
          <div>Name</div>
          <div>Email</div>
          <div>Position</div>
          <div>Status</div>
          <div>Message</div>
          <div>Actions</div>
          <div>Interview</div>
        </div>
        {rows.map((a) => (
          <div className="table__row" key={a._id}>
            <div><a href={`/admin-applicants/${a._id}`}>{a.name}</a></div>
            <div>{a.gmail}</div>
            <div>{a.position}</div>
            <div>
              <span className={`status-chip status-${(a.status || 'pending').toLowerCase()}`}>{a.status}</span>
            </div>
            <div>
              <input
                type="text"
                placeholder="Status message"
                value={messageById[a._id] ?? ''}
                onChange={(e) => setMessageById(prev => ({ ...prev, [a._id]: e.target.value }))}
                className="status-note-input"
              />
            </div>
            <div className="actions">
              <button className="btn btn--approve" onClick={() => onApproveReject(a._id, 'approved')}>Approve</button>
              <button className="btn btn--reject" onClick={() => onApproveReject(a._id, 'rejected')}>Reject</button>
            </div>
            <div>
              <button className="btn btn--schedule" onClick={() => openInterview(a)} disabled={a.status === 'rejected'} title={a.status === 'rejected' ? 'Cannot schedule for rejected applications' : ''}>Schedule</button>
              {a.interview?.scheduledAt && (
                <div className="interview-badge">
                  {new Date(a.interview.scheduledAt).toLocaleString()}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      
    </div>
  );
}


