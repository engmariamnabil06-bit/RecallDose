export type CurriculumSubject = { name: string; nameAr: string };
export type ProgramGroup = {
  id: string;
  name: string;
  nameAr: string;
  category: "Clinical faculties" | "Applied health sciences";
  duration: string;
  specialties: string[];
  subjects: CurriculumSubject[];
  trackSubjects?: Record<string, CurriculumSubject[]>;
};

const s = (pairs: Array<[string, string]>): CurriculumSubject[] =>
  pairs.map(([name, nameAr]) => ({ name, nameAr }));

/**
 * Egypt-only medical faculty starter catalog.
 * Subject lists are study maps, not official university timetables. Egyptian
 * faculty regulations, course titles and year placement vary by institution.
 */
export const curriculumPrograms: ProgramGroup[] = [
  {
    id: "medicine", name: "Medicine", nameAr: "الطب البشري", category: "Clinical faculties",
    duration: "خريطة استرشادية للمواد الطبية الشائعة في كليات الطب المصرية؛ راجع لائحة جامعتك لتوزيع المواد على السنوات.",
    specialties: ["Internal Medicine", "General Surgery", "Pediatrics", "Obstetrics & Gynecology", "Cardiology", "Neurology", "Psychiatry", "Dermatology", "Ophthalmology", "ENT", "Orthopedics", "Emergency Medicine", "Anesthesiology", "Family Medicine", "Radiology"],
    subjects: s([
      ["Human Anatomy", "التشريح"], ["Histology", "علم الأنسجة"], ["Embryology", "علم الأجنة"],
      ["Medical Physiology", "الفسيولوجيا الطبية"], ["Biochemistry", "الكيمياء الحيوية"], ["Genetics", "الوراثة"],
      ["Immunology", "المناعة"], ["Medical Microbiology", "الميكروبيولوجيا الطبية"], ["Parasitology", "الطفيليات"],
      ["Pathology", "علم الأمراض"], ["Pharmacology", "علم الأدوية"], ["Clinical Skills", "المهارات الإكلينيكية"],
      ["Community Medicine", "طب المجتمع"], ["Forensic Medicine", "الطب الشرعي"], ["Internal Medicine", "الباطنة"],
      ["General Surgery", "الجراحة العامة"], ["Pediatrics", "طب الأطفال"], ["Obstetrics & Gynecology", "النساء والتوليد"],
      ["Emergency Medicine", "طب الطوارئ"], ["Cardiology", "أمراض القلب"], ["Neurology", "الأمراض العصبية"],
      ["Psychiatry", "الطب النفسي"], ["Dermatology", "الأمراض الجلدية"], ["Ophthalmology", "طب وجراحة العيون"],
      ["ENT", "الأنف والأذن والحنجرة"], ["Orthopedics", "جراحة العظام"], ["Anesthesiology", "التخدير"],
      ["Radiology", "الأشعة"], ["Family Medicine", "طب الأسرة"], ["Clinical Ethics", "أخلاقيات المهنة"]
    ])
  },
  {
    id: "dentistry", name: "Dentistry", nameAr: "طب وجراحة الفم والأسنان", category: "Clinical faculties",
    duration: "خريطة استرشادية لطب الأسنان في الجامعات المصرية؛ تختلف اللائحة والتدريب الإكلينيكي حسب الجامعة.",
    specialties: ["Orthodontics", "Endodontics", "Periodontology", "Oral Surgery", "Prosthodontics", "Pediatric Dentistry", "Oral Medicine", "Restorative Dentistry"],
    subjects: s([
      ["Head & Neck Anatomy", "تشريح الرأس والرقبة"], ["Oral Biology", "بيولوجيا الفم"], ["Dental Histology", "أنسجة الأسنان"],
      ["Dental Materials", "مواد طب الأسنان"], ["Tooth Morphology", "تشريح وشكل الأسنان"], ["Oral Pathology", "أمراض الفم"],
      ["Oral Microbiology", "ميكروبيولوجيا الفم"], ["Preclinical Operative Dentistry", "الحشو التحضيري"],
      ["Restorative Dentistry", "طب الأسنان الترميمي"], ["Endodontics", "علاج الجذور"],
      ["Periodontology", "أمراض اللثة"], ["Prosthodontics", "التركيبات"], ["Orthodontics", "تقويم الأسنان"],
      ["Oral & Maxillofacial Surgery", "جراحة الفم والوجه والفكين"], ["Pediatric Dentistry", "أسنان الأطفال"],
      ["Oral Radiology", "أشعة الفم والأسنان"], ["Dental Public Health", "صحة الفم العامة"]
    ])
  },
  {
    id: "pharmacy", name: "Pharmacy", nameAr: "الصيدلة", category: "Clinical faculties",
    duration: "خريطة استرشادية للصيدلة وبرامج PharmD/BPharm في مصر؛ راجع لائحة كليتك للتفاصيل.",
    specialties: ["Clinical Pharmacy", "Pharmaceutical Industry", "Pharmaceutical Analysis", "Pharmacognosy", "Drug Information", "Pharmacovigilance", "Regulatory Affairs"],
    subjects: s([
      ["General Chemistry", "الكيمياء العامة"], ["Organic Chemistry", "الكيمياء العضوية"], ["Analytical Chemistry", "الكيمياء التحليلية"],
      ["Physical Pharmacy", "الصيدلة الفيزيائية"], ["Pharmaceutics", "الصيدلانيات"], ["Dosage Forms", "الأشكال الصيدلية"],
      ["Pharmaceutical Chemistry", "الكيمياء الصيدلية"], ["Medicinal Chemistry", "الكيمياء الدوائية"],
      ["Pharmacology", "علم الأدوية"], ["Pharmacotherapy", "العلاجيات"], ["Clinical Pharmacy", "الصيدلة الإكلينيكية"],
      ["Pharmacognosy", "العقاقير"], ["Pharmacokinetics", "حركية الدواء"], ["Toxicology", "علم السموم"],
      ["Pharmaceutical Microbiology", "الميكروبيولوجيا الصيدلية"], ["Biochemistry", "الكيمياء الحيوية"],
      ["Pathophysiology", "الفيزيولوجيا المرضية"], ["Drug Information", "معلومات الدواء"],
      ["Pharmacovigilance", "اليقظة الدوائية"], ["Community Pharmacy", "صيدلة المجتمع"],
      ["Hospital Pharmacy", "صيدلة المستشفيات"], ["Clinical Skills & Patient Counseling", "المهارات الإكلينيكية وإرشاد المريض"]
    ])
  },
  {
    id: "physiotherapy", name: "Physical Therapy", nameAr: "العلاج الطبيعي", category: "Clinical faculties",
    duration: "خريطة استرشادية للعلاج الطبيعي في مصر؛ تختلف المقررات والتدريب العملي بين الجامعات.",
    specialties: ["Musculoskeletal", "Neurological", "Pediatric", "Cardiopulmonary", "Sports", "Geriatric", "Women's Health", "Community Rehabilitation"],
    subjects: s([
      ["Functional Anatomy", "التشريح الوظيفي"], ["Human Physiology", "فسيولوجيا الإنسان"], ["Kinesiology", "علم الحركة"],
      ["Biomechanics", "الميكانيكا الحيوية"], ["Exercise Physiology", "فسيولوجيا التمرين"], ["Therapeutic Exercise", "التمرينات العلاجية"],
      ["Electrotherapy", "العلاج الكهربائي"], ["Manual Therapy", "العلاج اليدوي"], ["Clinical Assessment", "التقييم الإكلينيكي"],
      ["Musculoskeletal Rehabilitation", "تأهيل الجهاز العضلي الهيكلي"], ["Neurological Rehabilitation", "التأهيل العصبي"],
      ["Cardiopulmonary Physical Therapy", "العلاج الطبيعي القلبي التنفسي"], ["Pediatric Physical Therapy", "علاج طبيعي الأطفال"],
      ["Geriatric Rehabilitation", "تأهيل كبار السن"], ["Sports Rehabilitation", "التأهيل الرياضي"],
      ["Prosthetics & Orthotics", "الأطراف الصناعية والأجهزة التعويضية"], ["Research Methods", "مناهج البحث"]
    ])
  },
  {
    id: "nursing", name: "Nursing", nameAr: "التمريض", category: "Clinical faculties",
    duration: "خريطة استرشادية للتمريض في مصر؛ راجع لائحة كليتك وساعات التدريب المعتمدة.",
    specialties: ["Medical-Surgical", "Critical Care", "Emergency", "Pediatric", "Maternal & Newborn", "Psychiatric", "Community", "Oncology", "Operating Room"],
    subjects: s([
      ["Fundamentals of Nursing", "أساسيات التمريض"], ["Anatomy & Physiology", "التشريح والفسيولوجيا"],
      ["Health Assessment", "التقييم الصحي"], ["Fundamentals of Pharmacology", "أساسيات علم الأدوية"],
      ["Medical-Surgical Nursing", "تمريض الباطنة والجراحة"], ["Pediatric Nursing", "تمريض الأطفال"],
      ["Obstetric & Maternal Nursing", "تمريض النساء والأمومة"], ["Community Health Nursing", "تمريض صحة المجتمع"],
      ["Psychiatric Nursing", "تمريض الصحة النفسية"], ["Critical Care Nursing", "تمريض الحالات الحرجة"],
      ["Emergency Nursing", "تمريض الطوارئ"], ["Nursing Ethics", "أخلاقيات التمريض"],
      ["Infection Prevention", "مكافحة العدوى"], ["Patient Safety", "سلامة المريض"],
      ["Nursing Research", "بحوث التمريض"], ["Leadership & Management", "القيادة والإدارة"]
    ])
  },
  {
    id: "veterinary", name: "Veterinary Medicine", nameAr: "الطب البيطري", category: "Clinical faculties",
    duration: "خريطة استرشادية للطب البيطري في مصر؛ تختلف المقررات والتدريبات الحقلية حسب الجامعة.",
    specialties: ["Small Animal Medicine", "Large Animal Medicine", "Surgery", "Poultry", "Animal Reproduction", "Pathology", "Public Veterinary Health", "Food Safety"],
    subjects: s([
      ["Veterinary Anatomy", "التشريح البيطري"], ["Veterinary Histology", "الأنسجة البيطرية"],
      ["Animal Physiology", "فسيولوجيا الحيوان"], ["Veterinary Biochemistry", "الكيمياء الحيوية البيطرية"],
      ["Veterinary Microbiology", "الميكروبيولوجيا البيطرية"], ["Veterinary Parasitology", "الطفيليات البيطرية"],
      ["Veterinary Pathology", "الأمراض البيطرية"], ["Veterinary Pharmacology", "الأدوية البيطرية"],
      ["Animal Nutrition", "تغذية الحيوان"], ["Animal Genetics & Breeding", "الوراثة والتربية"],
      ["Veterinary Medicine", "الطب الباطني البيطري"], ["Veterinary Surgery", "الجراحة البيطرية"],
      ["Theriogenology", "التناسل والتوليد البيطري"], ["Poultry Diseases", "أمراض الدواجن"],
      ["Public Veterinary Health", "الصحة البيطرية العامة"], ["Food Hygiene", "صحة وسلامة الأغذية"]
    ])
  },
  {
    id: "applied-health-sciences", name: "Applied Health Sciences Technology", nameAr: "تكنولوجيا العلوم الصحية التطبيقية", category: "Applied health sciences",
    duration: "مسارات تكنولوجيا العلوم الصحية التطبيقية تختلف بين الجامعات؛ بعض المسارات أقسام داخل الكلية وليست كليات منفصلة.",
    specialties: ["Medical Laboratory Technology", "Radiology & Medical Imaging Technology", "Anesthesia & Intensive Care Technology", "Critical Care & Emergency Technology", "Respiratory Care Technology", "Dental Prosthetics Technology", "Medical Equipment Technology"],
    subjects: s([
      ["Human Anatomy & Physiology", "تشريح وفسيولوجيا الإنسان"], ["Medical Terminology", "المصطلحات الطبية"],
      ["Patient Care & Safety", "رعاية المريض وسلامته"], ["Medical Ethics", "أخلاقيات المهنة"],
      ["Infection Control", "مكافحة العدوى"], ["Basic Pathology", "أساسيات علم الأمراض"],
      ["Clinical Measurements", "القياسات الإكلينيكية"], ["Health Technology", "التكنولوجيا الصحية"],
      ["Medical Equipment", "الأجهزة الطبية"], ["Quality Assurance", "ضمان الجودة"],
      ["Research Methods", "مناهج البحث"], ["Clinical Practicum", "التدريب الإكلينيكي"]
    ]),
    trackSubjects: {
      "Medical Laboratory Technology": s([
        ["Hematology & Coagulation", "أمراض الدم والتجلط"], ["Clinical Chemistry", "الكيمياء الإكلينيكية"],
        ["Medical Microbiology", "الميكروبيولوجيا الطبية"], ["Medical Parasitology", "الطفيليات الطبية"],
        ["Immunology", "علم المناعة"], ["Blood Banking & Transfusion", "بنوك الدم ونقل الدم"],
        ["Histopathology & Cytology", "الأنسجة المرضية والخلايا"], ["Molecular Diagnostics", "التشخيص الجزيئي"],
        ["Specimen Collection & Processing", "سحب العينات وتجهيزها"], ["Laboratory Quality Control", "ضبط جودة المعامل"]
      ]),
      "Radiology & Medical Imaging Technology": s([
        ["Radiographic Anatomy", "التشريح الإشعاعي"], ["Radiation Physics", "فيزياء الإشعاع"],
        ["Radiographic Positioning", "أوضاع التصوير الإشعاعي"], ["Imaging Equipment & Quality Assurance", "أجهزة التصوير وضمان الجودة"],
        ["Computed Tomography Principles", "أساسيات الأشعة المقطعية"], ["MRI Principles", "أساسيات الرنين المغناطيسي"],
        ["Ultrasound Techniques", "تقنيات الموجات فوق الصوتية"], ["Radiation Protection", "الوقاية من الإشعاع"],
        ["Contrast Media Safety", "سلامة مواد التباين"], ["Image Processing & PACS", "معالجة الصور ونظم أرشفة الصور"]
      ]),
      "Anesthesia & Intensive Care Technology": s([
        ["Anesthesia Equipment", "أجهزة التخدير"], ["Airway Management", "التعامل مع مجرى الهواء"],
        ["Anesthesia Pharmacology", "علم أدوية التخدير"], ["Patient Monitoring", "مراقبة المريض"],
        ["Perioperative Care", "الرعاية المحيطة بالجراحة"], ["Recovery Room Care", "رعاية الإفاقة"],
        ["Fluid & Electrolyte Principles", "مبادئ السوائل والأملاح"], ["Critical Care Support", "دعم الرعاية الحرجة"]
      ]),
      "Critical Care & Emergency Technology": s([
        ["Emergency Assessment & Triage", "تقييم الحالات والطوارئ والفرز"], ["Basic & Advanced Life Support", "دعم الحياة الأساسي والمتقدم"],
        ["Patient Monitoring", "مراقبة المريض"], ["Trauma Care Principles", "مبادئ رعاية الإصابات"],
        ["Critical Care Procedures", "إجراءات الرعاية الحرجة"], ["Emergency Pharmacology", "علم أدوية الطوارئ"],
        ["Infection Prevention", "مكافحة العدوى"], ["Clinical Communication", "التواصل الإكلينيكي"]
      ]),
      "Respiratory Care Technology": s([
        ["Respiratory Assessment", "تقييم الجهاز التنفسي"], ["Pulmonary Function Tests", "اختبارات وظائف الرئة"],
        ["Oxygen Therapy", "العلاج بالأكسجين"], ["Airway Management", "التعامل مع مجرى الهواء"],
        ["Mechanical Ventilation", "التهوية الميكانيكية"], ["Arterial Blood Gas Analysis", "تحليل غازات الدم الشرياني"],
        ["Critical Care Respiratory Support", "دعم الجهاز التنفسي في الرعاية الحرجة"], ["Pulmonary Rehabilitation", "التأهيل الرئوي"]
      ]),
      "Dental Prosthetics Technology": s([
        ["Dental Anatomy", "تشريح الأسنان"], ["Dental Materials", "مواد الأسنان"],
        ["Fixed Prosthodontic Laboratory", "معمل التركيبات الثابتة"], ["Removable Prosthodontics", "التركيبات المتحركة"],
        ["Dental Ceramics", "خزف الأسنان"], ["Digital Dentistry & CAD/CAM", "طب الأسنان الرقمي والتصميم والتصنيع بالحاسوب"],
        ["Occlusion", "إطباق الأسنان"]
      ]),
      "Medical Equipment Technology": s([
        ["Medical Instrumentation", "الأجهزة والقياسات الطبية"], ["Electrical Safety", "السلامة الكهربائية"],
        ["Biomedical Equipment Maintenance", "صيانة الأجهزة الطبية الحيوية"], ["Clinical Engineering", "الهندسة الإكلينيكية"],
        ["Medical Imaging Equipment", "أجهزة التصوير الطبي"], ["Quality Assurance & Calibration", "ضمان الجودة والمعايرة"]
      ])
    }
  },
];

export const curriculumCategories = [
  "All medical faculties",
  "Clinical faculties",
  "Applied health sciences",
] as const;
