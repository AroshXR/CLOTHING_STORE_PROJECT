// models/ApplicantModel.js
const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const applicantSchema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    index: true
  },
  name: {
    type: String,
    required: [true, "Name is required"],
    trim: true,
    minlength: [2, "Name must be at least 2 characters long"],
    maxlength: [50, "Name cannot exceed 50 characters"],
        match: [/^[A-Za-z\s]+$/, "Name can only contain letters and spaces"]
  },
  gmail: {
    type: String,
    required: [true, "Email is required"],
    lowercase: true,
    trim: true,
    match: [
      /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
      "Please enter a valid email address"
    ]
  },
  age: {
    type: Number,
    required: [true, "Age is required"],
    min: [18, "Age must be at least 18 years old"],
    max: [45, "Age cannot exceed 45 years"]
  },
  address: {
    type: String,
    required: [true, "Address is required"],
    trim: true,
    minlength: [10, "Address must be at least 10 characters long"]
  },
  phone: {
    type: String,
    trim: true,
    match: [
      /^\+?[\d][\d\s-]{6,15}$/,
      "Please enter a valid phone number"
    ]
  },
  position: {
    type: String,
    required: [true, "Position is required"],
    trim: true
  },
  department: {
    type: String,
    required: [true, "Department is required"],
    trim: true
  },
  experience: {
    type: String,
    required: [true, "Experience is required"],
    trim: true
  },
  education: {
    type: String,
    required: [true, "Education is required"],
    trim: true
  },
  skills: {
    type: String,
    required: [true, "Skills are required"],
    trim: true
  },
  coverLetter: {
    type: String,
    required: [true, "Cover letter is required"],
    trim: true,
    minlength: [100, "Cover letter must be at least 100 characters long"]
  },
  resume: {
    filename: String,
    originalName: String,
    mimetype: String,
    size: Number
  },
  appliedAt: {
    type: Date,
    default: Date.now
  },
  status: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending"
  },
  statusMessage: {
    type: String,
    trim: true,
    maxlength: [500, "Status message cannot exceed 500 characters"]
  },
  interview: {
    scheduledAt: { type: Date },
    location: { type: String, trim: true, maxlength: 200 },
    mode: { type: String, enum: ["in-person", "online"], required: false },
    meetingLink: { type: String, trim: true },
    notes: { type: String, trim: true, maxlength: 1000 }
  }
}, { 
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for applicant's full profile
applicantSchema.virtual('profile').get(function() {
  return `${this.name} (${this.age} years old) - ${this.gmail}`;
});

// Index for better query performance
applicantSchema.index({ gmail: 1 });
applicantSchema.index({ status: 1 });

module.exports = mongoose.model("Applicant", applicantSchema);
