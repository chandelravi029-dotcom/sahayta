import dotenv from "dotenv";

dotenv.config();

/*
=========================================================
 SAHAYTA AI-ASSISTED EMERGENCY TRIAGE ENGINE
---------------------------------------------------------
 Works completely locally.
 No OpenAI API.
 No internet required.
 No API credits required.

 The engine analyzes:
 - Emergency type
 - Severity
 - People affected
 - Vulnerable people
 - Trapped/injured people
 - Immediate danger
 - Priority score
 - Recommended action
=========================================================
*/

export async function analyzeEmergency(description) {

    if (
        typeof description !== "string" ||
        !description.trim()
    ) {
        return {
            success: false,
            category: "Other",
            severity: "High",
            priorityScore: 70,
            peopleAffected: 0,
            vulnerablePeople: [],
            recommendedAction:
                "Human verification required",
            reason:
                "No emergency description provided.",
            aiFallback: false,
            engine:
                "Sahayta Local AI Triage Engine"
        };
    }

    const text = description
        .trim()
        .toLowerCase();

    // -----------------------------------------------------
    // STEP 1: Detect emergency category
    // -----------------------------------------------------

    let category = "Other";

    const categories = {

        Flood: [
            "flood",
            "floodwater",
            "flood water",
            "water entered",
            "water has entered",
            "heavy water",
            "water level",
            "water rising",
            "water rising rapidly",
            "submerged"
        ],

        Fire: [
            "fire",
            "flames",
            "burning",
            "burning building",
            "smoke",
            "house on fire",
            "building on fire"
        ],

        Earthquake: [
            "earthquake",
            "earth quake",
            "building collapsed",
            "building collapse",
            "collapsed building",
            "collapse",
            "rubble",
            "debris"
        ],

        Medical: [
            "injured",
            "injury",
            "unconscious",
            "bleeding",
            "blood",
            "not breathing",
            "heart attack",
            "medical emergency",
            "severe pain",
            "ambulance"
        ],

        Landslide: [
            "landslide",
            "mudslide",
            "mud slide",
            "rocks falling",
            "rockfall",
            "debris blocking road"
        ],

        Accident: [
            "accident",
            "crash",
            "collision",
            "vehicle accident",
            "car accident",
            "bike accident",
            "road accident",
            "bus accident"
        ]
    };

    for (const [type, keywords] of Object.entries(categories)) {

        if (
            keywords.some(keyword =>
                text.includes(keyword)
            )
        ) {
            category = type;
            break;
        }
    }


    // -----------------------------------------------------
    // STEP 2: Detect number of people
    // -----------------------------------------------------

    let peopleAffected = 0;

    const peoplePatterns = [
        /(\d+)\s*(people|persons|person|members|victims|individuals|people are)/i,
        /(\d+)\s*(of us|of them|people trapped)/i
    ];

    for (const pattern of peoplePatterns) {

        const match = text.match(pattern);

        if (match) {
            peopleAffected = parseInt(match[1], 10);
            break;
        }
    }


    // -----------------------------------------------------
    // STEP 3: Detect vulnerable people
    // -----------------------------------------------------

    const vulnerablePeople = [];

    if (
        text.includes("elderly") ||
        text.includes("old person") ||
        text.includes("old people") ||
        text.includes("grandmother") ||
        text.includes("grandfather") ||
        text.includes("senior citizen") ||
        text.includes("70 year") ||
        text.includes("80 year") ||
        text.includes("90 year")
    ) {
        vulnerablePeople.push("elderly");
    }

    if (
        text.includes("child") ||
        text.includes("children") ||
        text.includes("kid") ||
        text.includes("kids") ||
        text.includes("baby") ||
        text.includes("infant")
    ) {
        vulnerablePeople.push("children");
    }

    if (
        text.includes("disabled") ||
        text.includes("disability") ||
        text.includes("wheelchair")
    ) {
        vulnerablePeople.push("disabled person");
    }

    if (
        text.includes("pregnant") ||
        text.includes("pregnancy")
    ) {
        vulnerablePeople.push("pregnant person");
    }


    // -----------------------------------------------------
    // STEP 4: Detect dangerous conditions
    // -----------------------------------------------------

    const dangerFlags = [];

    if (
        text.includes("trapped") ||
        text.includes("stuck") ||
        text.includes("unable to escape") ||
        text.includes("cannot escape") ||
        text.includes("can't escape")
    ) {
        dangerFlags.push("trapped");
    }

    if (
        text.includes("injured") ||
        text.includes("injury") ||
        text.includes("bleeding") ||
        text.includes("unconscious") ||
        text.includes("not breathing")
    ) {
        dangerFlags.push("injury");
    }

    if (
        text.includes("immediate danger") ||
        text.includes("life threatening") ||
        text.includes("life-threatening") ||
        text.includes("dangerous")
    ) {
        dangerFlags.push("immediate danger");
    }

    if (
        text.includes("missing") ||
        text.includes("lost")
    ) {
        dangerFlags.push("missing person");
    }


    // -----------------------------------------------------
    // STEP 5: Calculate priority score
    // -----------------------------------------------------

    let priorityScore = 35;

    // Emergency category weights

    const categoryWeights = {
        Flood: 20,
        Fire: 30,
        Earthquake: 30,
        Medical: 30,
        Landslide: 28,
        Accident: 25,
        Other: 10
    };

    priorityScore +=
        categoryWeights[category] || 10;


    // Number of people

    if (peopleAffected >= 2) {
        priorityScore += 5;
    }

    if (peopleAffected >= 5) {
        priorityScore += 8;
    }

    if (peopleAffected >= 10) {
        priorityScore += 10;
    }

    if (peopleAffected >= 25) {
        priorityScore += 12;
    }


    // Vulnerable people

    priorityScore +=
        vulnerablePeople.length * 8;


    // Danger conditions

    if (dangerFlags.includes("trapped")) {
        priorityScore += 15;
    }

    if (dangerFlags.includes("injury")) {
        priorityScore += 15;
    }

    if (dangerFlags.includes("immediate danger")) {
        priorityScore += 12;
    }

    if (dangerFlags.includes("missing person")) {
        priorityScore += 10;
    }


    // -----------------------------------------------------
    // STEP 6: Special critical conditions
    // -----------------------------------------------------

    if (
        category === "Fire" &&
        dangerFlags.includes("trapped")
    ) {
        priorityScore += 10;
    }

    if (
        category === "Medical" &&
        dangerFlags.includes("injury")
    ) {
        priorityScore += 10;
    }

    if (
        category === "Earthquake" &&
        dangerFlags.includes("trapped")
    ) {
        priorityScore += 10;
    }


    // Limit score to 100

    priorityScore = Math.max(
        0,
        Math.min(
            100,
            Math.round(priorityScore)
        )
    );


    // -----------------------------------------------------
    // STEP 7: Determine severity
    // -----------------------------------------------------

    let severity = "Low";

    if (priorityScore >= 80) {
        severity = "Critical";
    }
    else if (priorityScore >= 60) {
        severity = "High";
    }
    else if (priorityScore >= 35) {
        severity = "Medium";
    }


    // -----------------------------------------------------
    // STEP 8: Recommended action
    // -----------------------------------------------------

    let recommendedAction =
        "Human verification required.";

    if (
        dangerFlags.includes("trapped")
    ) {

        recommendedAction =
            "Immediate rescue response and human verification required.";

    }
    else if (
        category === "Fire"
    ) {

        recommendedAction =
            "Evacuate the area and contact fire/emergency services.";

    }
    else if (
        category === "Flood"
    ) {

        recommendedAction =
            "Move to a safe elevated location and request rescue assistance.";

    }
    else if (
        category === "Earthquake"
    ) {

        recommendedAction =
            "Move away from damaged structures and request emergency rescue.";

    }
    else if (
        category === "Medical"
    ) {

        recommendedAction =
            "Request immediate medical assistance and ambulance support.";

    }
    else if (
        category === "Landslide"
    ) {

        recommendedAction =
            "Stay away from unstable slopes and request emergency assistance.";

    }
    else if (
        category === "Accident"
    ) {

        recommendedAction =
            "Secure the area and request emergency medical assistance.";

    }


    // -----------------------------------------------------
    // STEP 9: Generate explanation
    // -----------------------------------------------------

    const reasons = [];

    reasons.push(
        `${category} emergency detected`
    );

    if (peopleAffected > 0) {
        reasons.push(
            `${peopleAffected} people reported`
        );
    }

    if (vulnerablePeople.length > 0) {
        reasons.push(
            `vulnerable people: ${vulnerablePeople.join(", ")}`
        );
    }

    if (dangerFlags.includes("trapped")) {
        reasons.push(
            "people reported trapped"
        );
    }

    if (dangerFlags.includes("injury")) {
        reasons.push(
            "injury or medical danger detected"
        );
    }

    if (dangerFlags.includes("immediate danger")) {
        reasons.push(
            "immediate danger detected"
        );
    }

    const reason =
        reasons.join(". ") +
        `. Priority calculated at ${priorityScore}/100.`;


    // -----------------------------------------------------
    // FINAL RESULT
    // -----------------------------------------------------

    return {

        success: true,

        // This is NOT an OpenAI response.
        // It is Sahayta's local AI-assisted engine.
        aiFallback: false,

        engine:
            "Sahayta Local AI Triage Engine",

        category,

        severity,

        priorityScore,

        peopleAffected,

        vulnerablePeople,

        recommendedAction,

        reason
    };
}