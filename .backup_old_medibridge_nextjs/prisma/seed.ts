import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { config } from "dotenv";
config();

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding...");
  await prisma.doseLog.deleteMany();
  await prisma.medicineSchedule.deleteMany();
  await prisma.donorNotification.deleteMany();
  await prisma.bloodRequest.deleteMany();
  await prisma.triageResult.deleteMany();
  await prisma.labReport.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.prescription.deleteMany();
  await prisma.familyMember.deleteMany();
  await prisma.currentMedicine.deleteMany();
  await prisma.medicineBrand.deleteMany();
  await prisma.medicineGeneric.deleteMany();
  await prisma.caregiverPermission.deleteMany();
  await prisma.donor.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany();

  const pw = await bcrypt.hash("demo1234", 10);

  // ===== Patients =====
  const patientUser = await prisma.user.create({
    data: {
      email: "rahim@demo.bd", password: pw, name: "Md. Rahim Uddin", phone: "01711000001",
      role: "PATIENT", verified: true,
      patient: {
        create: {
          bloodGroup: "B+", age: 58, sex: "M", weight: 72, height: 168,
          chronicDiseases: JSON.stringify(["Hypertension","Type 2 Diabetes"]),
          allergies: JSON.stringify(["Penicillin","Sulfa drugs"]),
          emergencyContact: "01711222333", emergencyName: "Karim Uddin (son)",
        },
      },
    },
    include: { patient: true },
  });

  const elderUser = await prisma.user.create({
    data: {
      email: "ammu@demo.bd", password: pw, name: "Mrs. Salma Begum", phone: "01711000002",
      role: "PATIENT", verified: true,
      patient: {
        create: {
          bloodGroup: "O+", age: 71, sex: "F", weight: 58, height: 155,
          chronicDiseases: JSON.stringify(["Heart Disease","Arthritis"]),
          allergies: JSON.stringify(["Aspirin"]),
          emergencyContact: "01711000001", emergencyName: "Md. Rahim Uddin (son)",
        },
      },
    },
    include: { patient: true },
  });

  // ===== Doctors =====
  const drCardio = await prisma.user.create({
    data: {
      email: "dr.karim@demo.bd", password: pw, name: "Dr. Karim Ahmed", phone: "01911000001",
      role: "DOCTOR", verified: true,
      doctor: { create: { specialty: "Cardiology", bmdc: "A-12345", fee: 1500, location: "Chittagong Medical College", bio: "MBBS, MD (Cardiology), 15 years experience" } },
    },
    include: { doctor: true },
  });
  await prisma.user.create({
    data: {
      email: "dr.fatema@demo.bd", password: pw, name: "Dr. Fatema Khatun", phone: "01911000002",
      role: "DOCTOR", verified: true,
      doctor: { create: { specialty: "General Medicine", bmdc: "A-12346", fee: 800, location: "Apollo Imperial, Ctg", bio: "MBBS, FCPS (Medicine)" } },
    },
  });
  await prisma.user.create({
    data: {
      email: "dr.sumon@demo.bd", password: pw, name: "Dr. Sumon Hossain", phone: "01911000003",
      role: "DOCTOR", verified: true,
      doctor: { create: { specialty: "Emergency Medicine", bmdc: "A-12347", fee: 1000, location: "Evercare Hospital, Ctg" } },
    },
  });

  // ===== Donors =====
  await prisma.user.create({
    data: { email: "donor.shahid@demo.bd", password: pw, name: "Shahid Hasan", phone: "01811000001", role: "DONOR", verified: true,
      donor: { create: { bloodGroup: "B+", location: "Chittagong", available: true, lastDonation: new Date(Date.now() - 1000*60*60*24*120) } },
    },
  });
  await prisma.user.create({
    data: { email: "donor.nadia@demo.bd", password: pw, name: "Nadia Sultana", phone: "01811000002", role: "DONOR", verified: true,
      donor: { create: { bloodGroup: "B+", location: "Chittagong", available: true } },
    },
  });
  await prisma.user.create({
    data: { email: "donor.rafiq@demo.bd", password: pw, name: "Rafiq Islam", phone: "01811000003", role: "DONOR", verified: true,
      donor: { create: { bloodGroup: "O+", location: "Chittagong", available: true } },
    },
  });

  // ===== Caregiver =====
  const caregiver = await prisma.user.create({
    data: { email: "caregiver@demo.bd", password: pw, name: "Anika Rahim", phone: "01611000001", role: "CAREGIVER", verified: true },
  });
  await prisma.caregiverPermission.create({
    data: { caregiverId: caregiver.id, patientId: elderUser.id, approved: true },
  });

  // ===== Admin =====
  await prisma.user.create({
    data: { email: "admin@demo.bd", password: pw, name: "Platform Admin", role: "ADMIN", verified: true },
  });

  // ===== Family members for Rahim =====
  await prisma.familyMember.createMany({
    data: [
      { patientId: patientUser.patient!.id, relation: "father",     name: "Late Abdul Karim", diseases: JSON.stringify(["Diabetes","Hypertension","Heart Disease"]) },
      { patientId: patientUser.patient!.id, relation: "mother",     name: "Late Rabeya Begum", diseases: JSON.stringify(["Diabetes"]) },
      { patientId: patientUser.patient!.id, relation: "brother",    name: "Mohsin Uddin",      diseases: JSON.stringify(["Hypertension"]) },
      { patientId: patientUser.patient!.id, relation: "grandfather", name: "Late Sirajul Islam", diseases: JSON.stringify(["Heart Disease"]) },
    ],
  });

  // ===== Current medicines =====
  await prisma.currentMedicine.createMany({
    data: [
      { patientId: patientUser.patient!.id, name: "Metformin",  dosage: "500 mg", frequency: "2x daily after meal" },
      { patientId: patientUser.patient!.id, name: "Amlodipine", dosage: "5 mg",   frequency: "1x daily morning" },
      { patientId: elderUser.patient!.id,   name: "Atenolol",   dosage: "25 mg",  frequency: "1x daily morning" },
      { patientId: elderUser.patient!.id,   name: "Calcium",    dosage: "500 mg", frequency: "2x daily" },
    ],
  });

  // ===== Medicine schedules with dose logs =====
  const schedule = await prisma.medicineSchedule.create({
    data: {
      patientId: elderUser.patient!.id,
      medicine: "Atenolol 25 mg",
      dosage: "1 tablet",
      times: JSON.stringify(["08:00"]),
      startDate: new Date(Date.now() - 1000*60*60*24*7),
      endDate: new Date(Date.now() + 1000*60*60*24*23),
    },
  });
  const now = Date.now();
  const day = 1000 * 60 * 60 * 24;
  await prisma.doseLog.createMany({
    data: [
      { scheduleId: schedule.id, scheduledAt: new Date(now - 6*day), status: "TAKEN" },
      { scheduleId: schedule.id, scheduledAt: new Date(now - 5*day), status: "TAKEN" },
      { scheduleId: schedule.id, scheduledAt: new Date(now - 4*day), status: "MISSED" },
      { scheduleId: schedule.id, scheduledAt: new Date(now - 3*day), status: "TAKEN" },
      { scheduleId: schedule.id, scheduledAt: new Date(now - 2*day), status: "MISSED" },
      { scheduleId: schedule.id, scheduledAt: new Date(now - 1*day), status: "TAKEN" },
    ],
  });

  // ===== Generic medicines for the finder =====
  const gen1 = await prisma.medicineGeneric.create({
    data: { genericName: "Paracetamol", strength: "500 mg", dosageForm: "tablet", route: "oral" },
  });
  await prisma.medicineBrand.createMany({
    data: [
      { genericId: gen1.id, brandName: "Napa", manufacturer: "Beximco", price: 1.20 },
      { genericId: gen1.id, brandName: "Ace", manufacturer: "Square", price: 1.50 },
      { genericId: gen1.id, brandName: "Renova", manufacturer: "Renata", price: 1.00 },
    ],
  });
  const gen2 = await prisma.medicineGeneric.create({
    data: { genericName: "Omeprazole", strength: "20 mg", dosageForm: "capsule", route: "oral" },
  });
  await prisma.medicineBrand.createMany({
    data: [
      { genericId: gen2.id, brandName: "Losectil", manufacturer: "Eskayef", price: 6.00 },
      { genericId: gen2.id, brandName: "Seclo", manufacturer: "Square", price: 7.00 },
      { genericId: gen2.id, brandName: "Xeldrol", manufacturer: "Renata", price: 5.50 },
    ],
  });

  // ===== Sample lab report =====
  await prisma.labReport.create({
    data: {
      patientId: patientUser.patient!.id,
      reportName: "Fasting Blood Sugar Panel",
      values: JSON.stringify([
        { name: "Fasting Glucose", value: 185, unit: "mg/dL", reference: "70-100" },
        { name: "HbA1c", value: 8.4, unit: "%", reference: "<5.7" },
      ]),
      urgency: "ORANGE",
      reason: "Fasting glucose 185 (>140); HbA1c 8.4% suggests uncontrolled diabetes.",
    },
  });

  // ===== Doctor appointment / queue =====
  await prisma.appointment.create({
    data: {
      patientId: patientUser.patient!.id,
      doctorId: drCardio.doctor!.id,
      serial: 5,
      scheduledAt: new Date(Date.now() + 1000*60*60*2),
      status: "WAITING",
    },
  });

  console.log("Seed complete.");
  console.log("Login credentials (password = demo1234):");
  console.log("  Patient:    rahim@demo.bd");
  console.log("  Elder:      ammu@demo.bd");
  console.log("  Doctor:     dr.karim@demo.bd");
  console.log("  Donor:      donor.shahid@demo.bd");
  console.log("  Caregiver:  caregiver@demo.bd");
  console.log("  Admin:      admin@demo.bd");
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
