/**
 * What the exam bank lets a student choose from.
 *
 * Only names live here: a university, a year and a subject. No paper format,
 * no question count, no timing. How a given faculty sets its paper is not
 * something this file is allowed to claim, because nobody verified it - so the
 * bank leaves it blank and says so on the page instead of guessing.
 *
 * The universities are the ones whose medical faculties students in Egypt
 * actually sit papers at. A student at a university that is not listed can
 * still contribute: the contribution form accepts any university name, and the
 * list is a starting point, not a gate.
 */
export type University = { name: string; nameAr: string; city: string };

export const UNIVERSITIES: University[] = [
  { name: "Cairo University", nameAr: "جامعة القاهرة", city: "Giza" },
  { name: "Ain Shams University", nameAr: "جامعة عين شمس", city: "Cairo" },
  { name: "Alexandria University", nameAr: "جامعة الإسكندرية", city: "Alexandria" },
  { name: "Mansoura University", nameAr: "جامعة المنصورة", city: "Mansoura" },
  { name: "Tanta University", nameAr: "جامعة طنطا", city: "Tanta" },
  { name: "Zagazig University", nameAr: "جامعة الزقازيق", city: "Zagazig" },
  { name: "Assiut University", nameAr: "جامعة أسيوط", city: "Assiut" },
  { name: "Sohag University", nameAr: "جامعة سوهاج", city: "Sohag" },
  { name: "Minia University", nameAr: "جامعة المنيا", city: "Minia" },
  { name: "Benha University", nameAr: "جامعة بنها", city: "Benha" },
  { name: "Menoufia University", nameAr: "جامعة المنوفية", city: "Shebin El Kom" },
  { name: "Kafrelsheikh University", nameAr: "جامعة كفر الشيخ", city: "Kafrelsheikh" },
  { name: "Beni-Suef University", nameAr: "جامعة بني سويف", city: "Beni Suef" },
  { name: "Fayoum University", nameAr: "جامعة الفيوم", city: "Fayoum" },
  { name: "South Valley University", nameAr: "جامعة جنوب الوادي", city: "Qena" },
  { name: "Aswan University", nameAr: "جامعة أسوان", city: "Aswan" },
  { name: "Helwan University", nameAr: "جامعة حلوان", city: "Cairo" },
  { name: "October 6 University", nameAr: "جامعة ٦ أكتوبر", city: "6th of October" },
  { name: "Misr University for Science and Technology", nameAr: "جامعة مصر للعلوم والتكنولوجيا", city: "6th of October" },
  { name: "Nahda University", nameAr: "جامعة النهضة", city: "Beni Suef" },
];

/** The years a medical programme runs, in the order a student meets them. */
export const YEARS = [
  { id: "1", label: "Year 1", labelAr: "الفرقة الأولى" },
  { id: "2", label: "Year 2", labelAr: "الفرقة الثانية" },
  { id: "3", label: "Year 3", labelAr: "الفرقة الثالثة" },
  { id: "4", label: "Year 4", labelAr: "الفرقة الرابعة" },
  { id: "5", label: "Year 5", labelAr: "الفرقة الخامسة" },
  { id: "6", label: "Year 6", labelAr: "الفرقة السادسة" },
];

/**
 * Subjects offered as suggestions when nobody has contributed to one yet.
 *
 * A suggestion, not a curriculum: the form accepts any subject a student types,
 * because faculties order and name their subjects differently.
 */
export const SUBJECT_SUGGESTIONS = [
  "Anatomy", "Physiology", "Biochemistry", "Histology", "Embryology",
  "Pathology", "Pharmacology", "Microbiology", "Immunology", "Parasitology",
  "Community Medicine", "Forensic Medicine", "Internal Medicine", "Surgery",
  "Pediatrics", "Obstetrics and Gynaecology", "Psychiatry", "Ophthalmology",
  "ENT", "Orthopaedics", "Dermatology", "Radiology", "Anaesthesia",
];
