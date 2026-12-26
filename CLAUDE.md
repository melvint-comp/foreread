# Open Agentic Web Challenge — Official Competition Brief, Requirements and Constraints

## 1. Competition Overview

The **Open Agentic Web Challenge**, hosted by Cognizant, with technology contributions from Cognizant AI Lab, MIT Media Lab's NANDA program, Mozilla Otari, and AWS, challenges developers to build the open-source building blocks of a worldwide agentic web.

The competition envisions a web in which AI agents operate through existing browser and web technologies, enabling them to:

- Discover and communicate with other agents.
- Connect across different platforms and websites.
- Execute tasks and interact with web-based services.
- Operate through interoperable, discoverable agent networks.

Entrants are expected to develop working, open-source solutions that contribute to this vision.

Official resources:

- Competition website: https://worldwideagenticweb.org/
- Cognizant AI Lab: https://www.cognizant.com/us/en/ai-lab
- MIT Media Lab NANDA: https://www.media.mit.edu/projects/webagentica/overview/
- Mozilla Otari: https://otari.ai/
- AWS: https://aws.amazon.com/
- Official GitHub repository: https://github.com/cognizant-ai-labs/agentic-web
- Agentic Web implementation guide: https://github.com/cognizant-ai-labs/agentic-web/blob/main/README.md
- Minimum Viable Specification: https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md
- Hackathon submission portal: https://cognizant-agenticweb.devpost.com/

**Important technology constraint:** Do NOT use Mozilla Otari. This is an explicit personal preference and project constraint. Do not recommend, introduce, integrate, or make the project dependent on Otari, even though it is among the competition's technology contributors.

## 2. What We Are Expected to Build

Entrants must create a **working, publicly accessible open agentic website** using standard open web technologies that conforms to the official Open Agentic Web specification.

The competition encourages several possible approaches:

1. **Agentify an existing website:** Make an existing website discoverable and accessible to AI agents.
2. **Build agent discovery or trust infrastructure:** Develop tools that help agents discover, identify, communicate with, or establish trust in one another.
3. **Develop reusable agentic components:** Create open-source tools, services, or infrastructure that other developers can incorporate into their own agentic websites.

These are possible directions, not separate mandatory requirements. The project should demonstrate a meaningful contribution to the open agentic web.

## 3. Mandatory Technical Requirements

The submitted project must be a functioning open agentic website that satisfies the official specification.

The publicly accessible website must provide:

### 3.1 Agent Network Description

- A publicly accessible, specification-conforming `.json` file.
- The file must describe the agent network and its capabilities.
- Its structure and contents must comply with the official specification.

### 3.2 Browser Runtime

- A publicly accessible `runtime` file.
- The runtime must be capable of executing the agent network within the browser.
- Its implementation must comply with the official specification.

### 3.3 User/Agent Interface

- An interface that enables users or other agents to interact with the agent network.
- The interface must demonstrate the actual functionality of the underlying agent network.

### 3.4 Agent Interoperability

The agent network must support meaningful interaction with its website.

Depending on the implementation, it may additionally:

- Interact with other agentic websites.
- Be discovered or invoked by other agentic websites.
- Communicate with external agents or services.

External interoperability is encouraged, but the precise mandatory requirements must be determined from the official MVP specification rather than assumed.

### 3.5 LLM Configuration Interface

An interface allowing users to configure the LLMs and API keys used by agents is optional.

If implemented, it should be functional and appropriately handle API credentials.

## 4. Mandatory Submission Deliverables

The final Devpost submission must contain the following.

### 4.1 Public Website URL

Provide a publicly accessible URL to the working open agentic website.

The website must expose the required JSON description, browser runtime, and interaction interface.

### 4.2 Written Project Description

Provide a description explaining:

- The problem being addressed.
- The project's purpose and underlying idea.
- Its features and functionality.
- How its agent network operates.
- How it contributes to the open agentic web.

The description must accurately represent the implemented functionality.

### 4.3 Demonstration Video

Submit a publicly accessible YouTube video satisfying ALL of the following:

- Duration must be strictly less than two minutes.
- Must show the actual project running in a web browser.
- Must include the entrant personally explaining the project.
- Must be uploaded to YouTube with public visibility.
- The YouTube URL must be provided in the Devpost submission form.
- Must not contain third-party trademarks, copyrighted music, or other copyrighted material without appropriate permission.

Judges are not required to watch beyond the two-minute limit.

**Practical implication:** The demonstration must prioritize the project's strongest functionality, technical implementation, and contribution to the agentic web. Avoid spending excessive time on introductions or generic explanations.

### 4.4 Website Screenshots

Provide one or more screenshots of the website.

Screenshots should accurately represent the actual deployed project.

### 4.5 Additional Open-Source Contributions (Optional but Encouraged)

Entrants are encouraged to develop and share additional tools or services created during the competition.

Examples may include:

- Reusable agent discovery tools.
- Agent interoperability libraries.
- Open-source infrastructure.
- Reusable agentic web components.
- Developer tools that simplify building agentic websites.

These contributions may be considered under the **Potential Impact** judging criterion.

Where applicable, include public repository links and explain how other developers can reuse the contributions.

## 5. Project Eligibility and Operational Requirements

The project must satisfy the following conditions:

### 5.1 Functionality

- It must be publicly accessible.
- It must run consistently in a current web browser.
- Its actual functionality must match what is represented in the demonstration video and written description.

### 5.2 Platform Compatibility

The project must operate on its intended platform and satisfy the platform requirements specified by the competition.

### 5.3 Originality and Development Period

The project must either:

- Be newly created by the entrant; or
- Have existed before the submission period but undergone significant updates after the submission period began.

For previously existing projects, entrants must explain the significant updates made during the competition period.

## 6. Registration and Participation

Entrants must:

1. Visit https://cognizant-agenticweb.devpost.com/
2. Click **Join Hackathon**.
3. Create a free Devpost account or sign in to an existing account.
4. Complete registration to receive competition updates and access the submission process.
5. Review the official GitHub repository and technical specification.
6. Develop and deploy their project.
7. Submit the required deliverables through Devpost.

Participation constitutes consent for the sponsor and Devpost to collect and maintain entrant information for competition administration and publicity purposes, subject to the applicable terms.

## 7. Source-of-Truth and Compliance Rules

When making technical, architectural, or submission-related decisions, follow this evidence hierarchy:

1. **Official Minimum Viable Specification:** The definitive technical reference for determining whether the implementation conforms to the competition's requirements.
2. **Official GitHub repository and implementation documentation:** The reference for recommended implementation approaches, examples, and available tools.
3. **Official Devpost competition rules:** The reference for eligibility, submission requirements, and competition conditions.
4. **Official competition website:** Additional competition context and announcements.

Do not interpret the introductory competition description as a substitute for the actual technical specification.

If any requirements appear inconsistent, investigate the original documentation, identify the discrepancy, and explain which source governs the decision.

Do not invent mandatory requirements, claim compliance without evidence, or mistake optional features for compulsory deliverables.

When uncertain, distinguish clearly between:
- Explicitly mandatory requirements.
- Optional but encouraged features.
- Recommended implementation practices.
- Your own architectural recommendations.

## 8. How These Specifications Should Guide Project Development

Use this document as the consolidated competition brief throughout the project.

All project-related recommendations, implementation decisions, technical audits, and submission preparations must account for these requirements.

In particular:

- Prioritize genuine compliance with the official specification over superficial demonstrations.
- Build functionality that works in a real browser, not merely a convincing prototype.
- Ensure the deployed website, JSON description, and runtime are consistent with one another.
- Consider interoperability and reusability beyond the immediate project.
- Avoid unnecessary complexity that does not improve technical quality, competition compliance, or potential impact.
- Do not introduce Mozilla Otari under any circumstances.

**Ultimate objective:** Deliver a technically sound, publicly accessible, specification-compliant, open-source agentic website that demonstrates a meaningful and reusable contribution to the worldwide open agentic web.