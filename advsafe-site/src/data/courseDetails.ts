// Migrated from the course pages of https://www.advancesafe.com.sg/courses/<slug>/ (text as published).
// fee = "Final Fees" shown on the source page, in SGD including 9% GST (the individual fee).
// code = Course Code shown on the source page, when there is one.
// outcomes and outline are lists of the source items (h5 headings and li items).

export type CourseDetail = {
  code: string;
  fee: string;
  outcomes: string[];
  overview: string;
  outline: string[];
};

export const COURSE_DETAILS: Record<string, CourseDetail> = {
  "occupational-first-aid-ofac": {
    code: "TGS-2021008945",
    fee: "193.52",
    outcomes: ["First Aid Principles & Practices","Workplace First Aid Compliance","Workplace Injury Management & Treatment","CPR & AED Use","Breathing & Unconscious Patient Care","Safety, Prevention & Emergency Response"],
    overview: "The Occupational First Aid Course (OFAC) provides essential first aid training for the workplace, including CPR training, trauma management, injury treatment, and emergency response. Learn to assess risks and comply with workplace safety regulations under Singapore’s WSH Act. Ideal for employees, safety officers, and workplace responders.",
    outline: ["Principles and Practice of First Aid","Workplace First Aid Requirements","Workplace Injury Management (Wounds, Bleeding, Shock, Fractures)","Cardiopulmonary Resuscitation (CPR) & Use of AED Techniques","Breathing Difficulties (Choking) & The Unconscious Patient","Burn Management","Industrial Toxicology & Medical Emergencies","Safety and Accident Prevention","Handling and Transportation of the Injured"],
  },
  "occupational-first-aid-refresher-ofac": {
    code: "TGS-2021008947",
    fee: "164.02",
    outcomes: ["First Aid Principles & Practices","Workplace First Aid Compliance","Workplace Injury Management & Treatment","CPR & AED Use","Breathing & Unconscious Patient Care","Safety, Prevention & Emergency Response"],
    overview: "The Occupational First Aid Refresher Course (OFAR) helps professionals renew their skills and knowledge in workplace first aid. Review CPR, trauma management, injury treatment, and emergency response, ensuring compliance with Singapore’s WSH Act.",
    outline: ["Principles and Practice of First Aid","Workplace First Aid Requirements","Workplace Injury Management (Wounds, Bleeding, Shock, Fractures)","Cardiopulmonary Resuscitation (CPR) & Use of AED Techniques","Breathing Difficulties (Choking) & The Unconscious Patient","Burn Management","Industrial Toxicology & Medical Emergencies","Safety and Accident Prevention","Handling and Transportation of the Injured"],
  },
  "standard-first-aid-sfa": {
    code: "TGS-2021004130",
    fee: "106.20",
    outcomes: ["First Aid Principles & Practices","CPR & AED Use","Injury Management & Treatment","Breathing & Unconscious Patient Care","Safety, Prevention & Emergency Response"],
    overview: "The Standard First Aid with AED (SFA+AED) course is a pre-requisite for sports coaches and exercise professionals in Singapore who need to attain or renew their coaching license with SportSG. This course equips participants with critical first aid skills, including CPR and AED training, to effectively handle emergencies in sports, exercise, and fitness settings.",
    outline: ["Principles and Practice of First Aid","Cardiopulmonary Resuscitation (CPR) & Use of AED Techniques","Breathing Difficulties (Choking) & The Unconscious Patient","Burns, Poisoning & Medical Emergencies","Safety and Accident Prevention","Handling and Transportation of the Injured"],
  },
  "standard-first-aid-refresher-sfa": {
    code: "TGS-2021004130",
    fee: "106.20",
    outcomes: ["First Aid Principles & Practices","CPR & AED Use","Injury Management & Treatment","Breathing & Unconscious Patient Care","Safety, Prevention & Emergency Response"],
    overview: "The Standard First Aid Refresher Course is designed for individuals who need to renew their certification and refresh their knowledge of essential first aid skills. This course covers CPR, injury management, AED use, and emergency response techniques, ensuring that participants are equipped to respond effectively to medical emergencies. It is a practical, hands-on course ideal for individuals in various settings, including workplaces and sports.",
    outline: ["Principles and Practice of First Aid","Cardiopulmonary Resuscitation (CPR) & Use of AED Techniques","Breathing Difficulties (Choking) & The Unconscious Patient","Burns, Poisoning & Medical Emergencies","Safety and Accident Prevention","Handling and Transportation of the Injured"],
  },
  "child-first-aid-cfa": {
    code: "TGS-2026061990",
    fee: "118.00",
    outcomes: ["First Aid Principles & Practices","CPR & AED Use","Injury Management & Treatment","Breathing & Unconscious Patient Care","Child Emergency Response"],
    overview: "The Child First Aid (CFA) Course is a 2.5-day blended learning course designed for individuals responsible for the care and education of children. The course includes e-learning one week before class, followed by classroom-based and practical training (1.5 days) Accredited by the Singapore Resuscitation and First Aid Council (SRFAC) and recognized by the Early Childhood Development Agency (ECDA), this course provides essential first aid skills to effectively manage child-related emergencies. It is ideal for child care providers, teachers, and caregivers, equipping you with critical life-saving techniques such as CPR, AED use, choking management, and handling common childhood injuries. This certification is recognized within the child care sector, ensuring compliance with industry standards. First Aid Requirements for Childcare Centers Certification Requirement: For childcare center staff, the Principal/Key Personnel and at least two other program staff must hold a valid Child First Aid (CFA) certification accredited by SRFAC. Staffing Ratios: For centers caring for more than 150 children, an additional staff member with valid CFA certification is required for every additional 50 children or part thereof.",
    outline: ["Principles and Practice of First Aid","Breathing Difficulties (Choking) & The Unconscious Patient","Burns, Poisoning & Allergic Reactions","Common Child Injuries","Cardiopulmonary Resuscitation (CPR) & Use of AED Techniques"],
  },
  "child-first-aid-refresher-cfa": {
    code: "TGS-2026061988",
    fee: "112.10",
    outcomes: ["First Aid Principles & Practices","CPR & AED Use","Injury Management & Treatment","Breathing & Unconscious Patient Care","Child Emergency Response"],
    overview: "The Child First Aid Refresher Course is a 2-day program designed for individuals who are looking to update their knowledge and skills in child first aid. Accredited by the Singapore Resuscitation and First Aid Council (SRFAC) and recognized by the Early Childhood Development Agency (ECDA), this course ensures that professionals who care for children are well-prepared to respond to emergencies. The course includes e-learning one week before class, followed by classroom-based and practical training (1.5 days). It is ideal for childcare workers, teachers, and caregivers who already have prior child first aid certification but need to refresh their skills to meet current standards and compliance. First Aid Requirements for Childcare Centers Certification Requirement: For childcare center staff, the Principal/Key Personnel and at least two other program staff must hold a valid Child First Aid (CFA) certification accredited by SRFAC. Staffing Ratios: For centers caring for more than 150 children, an additional staff member with valid CFA certification is required for every additional 50 children or part thereof.",
    outline: ["Principles and Practice of First Aid","Breathing Difficulties (Choking) & The Unconscious Patient","Burns, Poisoning & Allergic Reactions","Common Child Injuries","Cardiopulmonary Resuscitation (CPR) & Use of AED Techniques"],
  },
  "basic-cardiac-life-support-bcls": {
    code: "TGS-2022010963",
    fee: "88.50",
    outcomes: ["BCLS Techniques","CPR & AED Use","Airway & Breathing Support","Patient Monitoring","Healthcare Emergency Response"],
    overview: "The Basic Cardiac Life Support (BCLS) + AED course is essential for healthcare professionals, including those working in nursing homes, hospitals, and clinics. This 1-day course covers critical life-saving skills, such as CPR, AED operation, and emergency response, tailored for the healthcare setting. Participants will learn how to manage cardiac emergencies and improve patient safety during critical situations.",
    outline: ["Adult Cardiopulmonary Resuscitation","Relief of Foreign Body Airway Obstruction (Adult)","Child Cardiopulmonary Resuscitation","Relief of Foreign Body Airway Obstruction (Child)","Infant Cardiopulmonary Resuscitation","Relief of Foreign Body Airway Obstruction (Infant)","Application of Automated External Defibrillator (AED)"],
  },
  "basic-cardiac-life-support-refresher-bcls": {
    code: "TGS-2022010964",
    fee: "64.90",
    outcomes: ["BCLS Techniques","CPR & AED Use","Airway & Breathing Support","Patient Monitoring","Healthcare Emergency Response"],
    overview: "The Basic Cardiac Life Support (BCLS) + AED Refresher Course is a half-day morning session for healthcare professionals to renew essential life-saving skills. Review CPR, AED use, and emergency protocols specific to healthcare settings, ensuring you’re up-to-date with the latest practices in cardiac care.",
    outline: ["Adult Cardiopulmonary Resuscitation","Relief of Foreign Body Airway Obstruction (Adult)","Child Cardiopulmonary Resuscitation","Relief of Foreign Body Airway Obstruction (Child)","Infant Cardiopulmonary Resuscitation","Relief of Foreign Body Airway Obstruction (Infant)","Application of Automated External Defibrillator (AED)"],
  },
  "courses-cert-first-aid-aed-bfa": {
    code: "",
    fee: "119.90",
    outcomes: ["First Aid Principles & Practices","CPR & AED Use","Breathing & Unconscious Patient Care","Safety, Prevention & Emergency Response"],
    overview: "The CERT First Aid + AED course covers critical life-saving techniques to manage emergencies in both personal and professional settings. From CPR and AED to treating injuries, this course is designed for anyone—whether you are a first-time learner or want to refresh your skills. Ideal for workplace responders, CERT teams, volunteers, and community members, this course prepares you to respond effectively in emergencies.",
    outline: ["Principles and Practice of First Aid","Management of Sprains, Dislocations, Cuts, Fractures, and Burns","Improvised Carrying Techniques","CPR & AED Training"],
  },
  "cpr-aed-hands-only": {
    code: "",
    fee: "87.20",
    outcomes: ["CPR Techniques (Hands-Only)","AED Use and Operation","Emergency Response Skills","Recognizing Cardiac Arrest"],
    overview: "The CPR + AED (Hands-Only) course is designed to equip you with the basic skills needed to respond confidently during a cardiac emergency. Focusing on hands-only CPR and AED use, this course is ideal for everyone—from individuals seeking to learn life-saving skills to those wishing to refresh their knowledge.",
    outline: ["Introduction to Cardiac Arrest and Emergency Response","Hands-Only CPR Techniques","AED Use and Operation","Recognizing the Signs of Cardiac Arrest","Practice Scenarios and Simulations"],
  },
  "confined-space-supervisor-course": {
    code: "TGS-2026064829",
    fee: "135.70",
    outcomes: [],
    overview: "The Supervise Work in Confined Space Operation course prepares supervisors and safety personnel to oversee confined space entry and work. You’ll learn how to check entry permits, identify hazards, oversee the use of gas detection instruments and protective equipment, and assist in implementing an emergency response plan. What You’ll Learn Explain Confined Space Supervisor Duties under WSH Legislation and Relevant Codes of Practice Identify Confined Space Hazards and Apply Control Measures Apply the Confined Space Entry Permit System Use Gas Detection Instruments and Other Safety Controls Oversee the Safe Use of Personal and Respiratory Protective Equipment Assist in Implementing a Confined Space Emergency Response Plan Course Fees and Subsidies Individual Corporate Individuals from 21 to 39 years Old Individuals from 40 Years Old and above Course Fees $230.00 Course Fees $230.00 9% GST $20.70 9% GST $20.70 50% Subsidies $115.00 70% Subsidies $69.00 Final Fees $135.70 Final Fees $89.70 SkillsFuture Credits eligible for Singaporeans aged 25 years old and above Subsidies only available for Singaporeans and Permanent Residents",
    outline: ["Confined Space Supervisor Duties","Hazard Identification & Controls","Confined Space Entry Permits","Gas Detection & Monitoring","Personal & Respiratory Protection","Emergency Response Planning"],
  },
  "bizsafe-level-4-course-workplace-safety-and-health-management-system": {
    code: "TGS-2026064827",
    fee: "324.50",
    outcomes: [],
    overview: "The bizSAFE Level 4 course prepares managers, safety and health personnel, and line supervisors to lead their organisation’s Workplace Safety and Health Management System (WSHMS) programme. You’ll review your organisation’s existing safety practices and develop an implementation plan aligned with SS ISO 45001 and Singapore’s Code of Practice on WSH Risk Management. What You’ll Learn Review WSH Policies and Set Safety Objectives Assess Workplace Risks and Develop Operational Controls Plan for Workplace Emergencies Monitor WSH Performance and Evaluate Compliance Plan Internal Audits and Management Reviews Investigate Incidents and Plan Corrective Actions Develop and Present a WSH Management System Implementation Plan Course Fees and Subsidies Individual Corporate Individuals from 21 to 39 years Old Individuals from 40 Years Old and above Course Fees $550.00 Course Fees $550.00 9% GST $49.50 9% GST $49.50 50% Subsidies $275.00 70% Subsidies $165.00 Final Fees $324.50 Final Fees $214.50 SkillsFuture Credits eligible for Singaporeans aged 25 years old and above Subsidies only available for Singaporeans and Permanent Residents",
    outline: ["WSH Policy & Objectives","Risk Assessment & Controls","Emergency Preparedness","Performance Monitoring","Internal Audits & Reviews","WSHMS Implementation Plan"],
  },
  "bizsafe-level-2-develop-risk-management-implementation-plan": {
    code: "TGS-2024052143",
    fee: "188.80",
    outcomes: [],
    overview: "The bizSAFE Level 2 course equips participants with the essential skills to develop and implement a comprehensive Risk Management (RM) plan. Crucial for organizations seeking WSH compliance, this course ensures you meet regulatory requirements and earn your bizSAFE Level 2 certification. Learn how to create a compliant risk management plan, identify hazards, assess risks, and implement risk control strategies. Course Overview Verify Risk Management Expectations Form a Risk Management Team Establish Hazard Identification Methodology Develop Risk Control Measures Create a Risk Management Plan Present Risk Management Plan Communicate Risks and Controls Course Fees and Subsidies Individual Corporate Individuals from 21 to 39 years Old Individuals from 40 Years Old and above Course Fees $320.00 Course Fees $320.00 9% GST $28.80 9% GST $28.80 50% Subsidies $160.00 70% Subsidies $224.00 Final Fees $188.80 Final Fees $124.80 SkillsFuture Credits eligible for Singaporeans aged 25 years old and above Subsidies only available for Singaporeans and Permanent Residents",
    outline: ["Risk Management Basics","Hazard Identification","Risk Assessment Skills","Risk Control Strategies","Develop Risk Plans","Team Leadership","Monitoring & Evaluation","Risk Communication"],
  },
  "working-safely-around-energised-electrical-systems": {
    code: "",
    fee: "163.50",
    outcomes: [],
    overview: "Working Safely Around Energised Electrical Systems is designed for personnel who work near energised electrical equipment or installations. The course covers how to recognise electrical hazards, take precautions before starting work and respond to an electrical emergency. What You’ll Learn Identify electrical hazards, including electric shock, burns and arc flash. Recognise electrical warning signs and understand the purpose of barriers and restricted areas. Identify the safety checks and precautions to take before working near energised electrical equipment Explain the role of personal protective equipment (PPE) in reducing exposure to electrical hazards Recognise when to stop work and report an unsafe condition. Describe how to raise the alarm and get help during an electrical emergency. Course Fees and Subsidies Individuals & Corporate Course Fees $150.00 9% GST $13.50 Final Fees $163.50 SkillsFuture Credits are not eligible for this course. Private training options available for above 8 pax.",
    outline: ["Identify Live Room Electrical Hazards","Legal duties and the Electrical Safety Management Programme","Manage Live Room Supervision and Access","Follow Entry, Visitor and Key Controls","Review Risk Assessments and Permits-to-Work","Check Isolation and LOTO, Inspect and Respond to Emergencies"],
  },
  "apply-workplace-safety-and-health-in-logistics-and-transportation": {
    code: "TGS-2024052142",
    fee: "29.50",
    outcomes: [],
    overview: "The Apply Workplace Safety and Health in Logistics and Transportation course is ideal for logistics and transportation workers. It covers hazard identification, WSH Act compliance, and safety measures tailored for this sector. Course Overview Understand WSH Act compliance and legal responsibilities for workplace safety Identify common hazards in logistics and transportation Recognize and interpret industrial safety signs Master the use of Personal Protective Equipment (PPE) for logistics safety Implement safety precautions for specific hazards in logistics and transportation Respond effectively to fire emergencies and evacuations Course Fees and Subsidies Individual Corporate Individuals from 21 to 39 years Old Individuals from 40 Years Old and above Course Fees $50.00 Course Fees $50.00 9% GST $4.50 9% GST $4.50 50% Subsidies $25.00 70% Subsidies $35.00 Final Fees $29.50 Final Fees $19.50 SkillsFuture Credits eligible for Singaporeans aged 25 years old and above Subsidies only available for Singaporeans and Permanent Residents",
    outline: ["Understand Legal Obligations","Identify and Assess Hazards","Implement Preventive Measures","Proper Use of PPE in Logistics","Effective Emergency Response in Logistics","Safe Work Practices in Transportation"],
  },
  "power-tools-safety-course": {
    code: "",
    fee: "87.20",
    outcomes: [],
    overview: "This Power Tools Safety Training course is tailored for workers in industries such as Metalworking, Manufacturing, and Construction. The course focuses on educating participants to safely use portable and bench power tools. Learners will gain knowledge on identifying tool hazards, understanding WSH Act safety requirements, and applying safety practices to minimize accidents and enhance workplace safety. Course Overview Understand the WSH Act and safety regulations Identify and control power tool hazards Learn about common accidents associated with power tools Introduction to different types of power tools and proper usage Explore types of safety guarding and controls Pre-operation checks for power tools Use of proper PPE Course Fees Individuals & Corporate Course Fees $80.00 9% GST $7.20 Final Fees $87.20 SkillsFuture Credits are not eligible for this course. Private training options available for above 8 pax. Register Interest FAQ’s Who is this course for? Workers, supervisors, and managers in manufacturing, construction, metalworking, and other industries that use portable and bench power tools. Suitable for anyone responsible for tool safety. How long is the course? The course lasts half a day (4 hours) and includes both theoretical and practical training sessions. What are the prerequisites for enrolling? Participants should have at least ES WPLN Level 5 or equivalent. Pregnant individuals or those with certain medical conditions (e.g., heart or joint issues) should consult a doctor prior to enrolling. What are the assessment methods for this course? The course includes written assessment. Participants must achieve 100% competency in both components to receive certification. What certificate will I receive upon completion? Upon successful completion of the course, you will receive a Certificate in Power Tools Safety. What are the payment methods? We accept various payment methods, including bank transfers , and PayNow . Payment details will be provided upon registration. How do I register for the course? You can register for the course by visiting the registration link. Alternatively, you can contact us directly to register via email or phone. Stay Updated With Our Newsletter We strive to uphold our beliefs and core values to create a safer and more efficient work environment in Singapore. Contact Information 21 Woodlands Close #06-44, Primz Bizhub Singapore 737854 +65 6252 4456 Sitemap Home About Us Our Courses WSH Services Our Client Reviews Blog Location Helpful Links Contact Us Privacy Policy Terms & Conditions Our Socials Facebook Instagram Linkedin Youtube Tiktok Company UEN Number - 201210970H Copyright &copy; 2026 Advance Safe Consultants. All rights reserved.",
    outline: ["WSH Compliance","Tool Hazard Identification","Accident Prevention","Tool Usage Practices","Safety Guarding","PPE Use"],
  },
  "effective-customer-relationships-in-retail": {
    code: "TGS-2024049815",
    fee: "236.00",
    outcomes: [],
    overview: "This course is aligned with the Skills Framework for Retail under Workforce Skills Qualifications (WSQ). It supports employers in meeting the Progressive Wage Model (PWM) training requirements for retail sector staff, ensuring compliance while boosting service excellence. Under Singapore’s Progressive Wage Model for the retail sector , employers must ensure eligible staff complete at least one WSQ module relevant to their role. The Effective Customer Relationships in Retail course is designed for retail professionals seeking to foster stronger, more lasting relationships with customers. This course teaches participants how to identify customer preferences, communicate effectively, and personalize service delivery to improve customer satisfaction, enhance loyalty, and build a thriving retail environment. Course Overview Understand the importance of customer preferences Master communication skills Maintain and manage customer records Adapt service delivery strategies Collect and analyze customer feedback Course Fees and Subsidies Individual Corporate Individuals from 21 to 39 years Old Individuals from 40 Years Old and above Course Fees $400.00 Course Fees $400.00 9% GST $36.00 9% GST $36.00 50% Subsidies $200.00 70% Subsidies $280.00 Final Fees $236.00 Final Fees $156.00 SkillsFuture Credits eligible for Singaporeans aged 25 years old and above Subsidies only available for Singaporeans and Permanent Residents",
    outline: ["Understand Customer Preferences","Apply Active Listening","Maintain Accurate Customer Records","Adapt Service Delivery","Monitor and Improve Customer Satisfaction"],
  },
  "customer-loyalty-the-key-to-growth": {
    code: "TGS-2024051980",
    fee: "153.40",
    outcomes: [],
    overview: "This course is aligned with the Skills Framework for Retail under Workforce Skills Qualifications (WSQ). It supports employers in meeting the Progressive Wage Model (PWM) training requirements for retail sector staff, ensuring compliance while boosting service excellence. Under Singapore’s Progressive Wage Model for the retail sector , employers must ensure eligible staff complete at least one WSQ module relevant to their role. The Customer Loyalty course provides retail professionals with the necessary skills to implement, manage, and optimize customer loyalty programs. Participants will learn to align these programs with business goals, promote them effectively, and manage stock and resources to ensure smooth operations and long-term customer retention. Course Overview Identify Customer Loyalty & Retention Programs Promote Loyalty Programs Effectively Optimize Stock Management Link Stock Management to Loyalty Effectiveness Course Fees and Subsidies Individual Corporate Individuals from 21 to 39 years Old Individuals from 40 Years Old and above Course Fees $260.00 Course Fees $260.00 9% GST $23.40 9% GST $23.40 50% Subsidies $130.00 70% Subsidies $182.00 Final Fees $153.40 Final Fees $101.40 SkillsFuture Credits eligible for Singaporeans aged 25 years old and above Subsidies only available for Singaporeans and Permanent Residents",
    outline: ["Identify Customer Loyalty Programs","Promote Loyalty Programs Effectively","Optimize Stock Management for Loyalty","Improve Customer Engagement","Align Loyalty with Business Strategies"],
  },
  "crisis-management-strategies-course": {
    code: "TGS-2024051982",
    fee: "177.00",
    outcomes: [],
    overview: "This course is aligned with the Skills Framework for Retail under Workforce Skills Qualifications (WSQ). It supports employers in meeting the Progressive Wage Model (PWM) training requirements for retail sector staff, ensuring compliance while boosting service excellence. Under Singapore’s Progressive Wage Model for the retail sector , employers must ensure eligible staff complete at least one WSQ module relevant to their role. The Crisis Management Strategies course equips retail professionals with the skills to respond to crises, ensure business continuity, and manage disruptions. Focused on retail-specific challenges like stock shortages, product recalls, and customer safety incidents, this course helps you build resilient crisis plans, coordinate across departments, and implement effective crisis communication strategies. Learn to safeguard operations, maintain customer trust, and navigate high-pressure situations in retail environments. Course Overview Coordinate Crisis Response & Recovery Ensure Continuity of Critical Business Functions Recommend Improvements to Crisis Management Plans Identify Critical Business Functions & Vulnerabilities Crisis Leadership & Communication Course Fees and Subsidies Individual Corporate Individuals from 21 to 39 years Old Individuals from 40 Years Old and above Course Fees $300.00 Course Fees $300.00 9% GST $27.00 9% GST $27.00 50% Subsidies $150.00 70% Subsidies $210.00 Final Fees $177.00 Final Fees $117.00 SkillsFuture Credits eligible for Singaporeans aged 25 years old and above Subsidies only available for Singaporeans and Permanent Residents",
    outline: ["Master Crisis Response Coordination","Ensure Business Function Continuity","Evaluate and Improve Crisis Plans","Identify Business Vulnerabilities","Strengthen Crisis Leadership Skills"],
  },
  "vehicle-and-banksman-safety-course": {
    code: "",
    fee: "130.80",
    outcomes: ["Identify Common Vehicle Movement Hazards","Recognise Machinery Blind Spots","Apply Hand Signal Communication","Safe Worksite Traffic Control","Respond Promptly to On-site Emergencies"],
    overview: "The Vehicle & Machinery Banksman Safety Course equips participants with the essential skills to guide and direct vehicle and machinery movement safely within worksites. Through practical training and case studies, learners will understand common hazards, blind spots, and effective communication techniques using standard hand signals. This course aligns with Singapore’s Workplace Safety and Health (WSH) requirements and aims to prevent accidents involving reversing vehicles and heavy equipment. Ideal for workers, supervisors, and safety personnel, it promotes a safer and more coordinated work environment across industries.",
    outline: ["Introduction to Vehicle and Machinery Banksman Responsibilities","Workplace Safety and Legal Framework in Singapore","Hazard Identification and Risk Awareness for Banksmen","Hand Signals and Communication Techniques for Vehicle Guidance","Case Studies on Vehicle and Machinery Incidents","Emergency Response and Incident Management for Banksmen"],
  },
  "btcc-traffic-control-courses-for-workers": {
    code: "",
    fee: "109.00",
    outcomes: ["Traffic Control Techniques","Worksite Safety Compliance","Managing Traffic Flow","Effective Communication in Traffic Control","Risk Management for Worksite Traffic"],
    overview: "The Basic Traffic Control for Workers course equips workers with vital skills to perform traffic controller duties safely on roads, following the LTA Code of Practice for Traffic Control at Work Zones. Participants will learn safe methods for placing, operating, and maintaining traffic control devices. This course ensures workers can protect themselves and the public while managing traffic at worksites, including flagging and portable traffic light installation.",
    outline: ["Introduction to Traffic Control & Safety Regulations (LTA Code of Practice)","Managing Worksite Traffic Flow","Effective Communication for Traffic Controllers","Risk Management & Safety Procedures","Practical Traffic Control Scenarios"],
  },
  "tcmc-traffic-control-manager-course": {
    code: "",
    fee: "174.40",
    outcomes: ["Managing Traffic Control Teams","LTA Code of Practice Compliance","Effective Traffic Flow Management","Risk Mitigation & Safety Procedures","Supervisory Skills for Traffic Controllers","Hands-On Traffic Control Scenarios"],
    overview: "The Traffic Control Manager Course is designed for appointed personnel responsible for overseeing and managing traffic control at work zones. This course focuses on LTA’s Code of Practice for Traffic Control at Work Zones (2019) and provides in-depth training on the management of traffic control practices, ensuring compliance with road safety regulations and preventing accidents. Attendees will develop skills to effectively supervise traffic control teams, manage the installation and operation of traffic control devices, and ensure overall safety at work sites.",
    outline: ["Introduction to LTA’s Code of Practice: Traffic Control at Work Zones (2019)","Effective Traffic Control Management & Supervision","Implementing Road Safety Practices & Preventive Measures","Traffic Flow Management Techniques for Work Zones","Managing Personnel and Traffic Control Devices","Risk Management and Safety Procedures","Practical Scenarios in Traffic Control Management"],
  },
  "tcsc-traffic-control-supervisor-course": {
    code: "",
    fee: "261.60",
    outcomes: ["Managing Traffic Control Teams","LTA Code of Practice Compliance","Effective Traffic Flow Management","Risk Mitigation & Safety Procedures","Supervisory Skills for Traffic Controllers","Hands-On Traffic Control Scenarios"],
    overview: "The Traffic Control Supervisor Course is designed for personnel responsible for supervising traffic control at work zones. This comprehensive 1-day course focuses on LTA’s Code of Practice for Traffic Control at Work Zones (2019) and equips supervisors with the skills to manage traffic control teams, ensure safety protocols, and comply with road safety regulations. Participants will learn to oversee traffic flow, manage devices, and implement preventive safety measures, ensuring smooth operations at worksites.",
    outline: ["Introduction to LTA’s Code of Practice: Traffic Control at Work Zones (2019)","Supervisory Skills for Effective Traffic Control Management","Implementing Safety Practices & Preventive Measures","Managing Traffic Flow and Road Safety at Work Zones","Overseeing Traffic Control Devices and Personnel","Risk Management and Safety Procedures","Practical Scenarios in Traffic Control Supervision"],
  },
  "fwtc-fire-watch-training-course": {
    code: "",
    fee: "109.00",
    outcomes: ["Understand Fire Safety Basics","Identify Fire Hazards & Risks in High-Risk Environments","Implement Fire Prevention Measures","Master Emergency Response & Evacuation Protocols","Proper Use of Fire Extinguishers & Safety Systems"],
    overview: "The Fire Watch Training Course is specifically designed for fire watchmen, fire watchers, fire patrollers, and security personnel tasked with ensuring fire safety during high-risk activities such as hot work operations. This course provides essential fire safety knowledge, including hazard identification, fire prevention measures, emergency response procedures, and evacuation protocols. Participants will also gain practical experience in using fire extinguishers and fire safety systems, ensuring compliance with fire safety regulations and workplace safety standards.",
    outline: ["Introduction to Fire Safety Principles","Identifying Fire Hazards & Risk Assessment","Fire Prevention & Control Measures","Fire Extinguishers & Suppression Systems","Emergency Response & Evacuation Procedures","Hands-on Fire Safety Drills"],
  },
  "fire-safety-awareness-course": {
    code: "",
    fee: "109.00",
    outcomes: ["Understand Fire Safety Basics","Identify Fire Hazards & Risks","Implement Fire Prevention Measures","Master Emergency Response & Evacuation Protocols","Proper Use of Fire Extinguishers & Safety Systems"],
    overview: "The Fire Safety Awareness Course is designed to equip participants with the critical knowledge and practical skills to handle fire safety effectively. This course covers fire hazards, fire prevention techniques, emergency response procedures, and safe evacuation practices. Participants will also learn how to operate fire extinguishers and use fire safety systems correctly, ensuring compliance with fire safety regulations and workplace safety standards.",
    outline: ["Introduction to Fire Safety Principles","Identifying Fire Hazards & Risk Assessment","Fire Prevention & Control Measures","Fire Extinguishers & Suppression Systems","Emergency Response & Evacuation Procedures","Hands-on Fire Safety Drills"],
  },
};
