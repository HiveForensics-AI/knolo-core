# DICOM De-Identification & PHI Boundary Policy (PS3.15)

- **Tag scrubbing:** Strip direct patient identifiers (`PatientName`, `PatientID`, `PatientBirthDate`, `OtherPatientIDs`, `ReferringPhysicianName`) before leaving the hospital PACS boundary.
- **UID remapping:** Replace `StudyInstanceUID`, `SeriesInstanceUID`, and `SOPInstanceUID` deterministically with salted per-study pseudonyms; never log the raw salt in inference telemetry.
- **Burned-in annotation gate:** Reject or mask ultrasound/fluoroscopy frames with `BurnedInAnnotation = YES` prior to external model evaluation.
- **Private tag handling:** Drop unwhitelisted private DICOM groups (`(gggg,eeee)` with odd `gggg`) unless explicitly cleared by clinical governance.
