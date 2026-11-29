**iCare Fitness CRM — Locked Master Design Template & Modular Architecture**

Act as an elite senior software architect, full-stack developer, UX/UI designer, and enterprise design system specialist.

Your objective is to convert my current approved iCare Fitness CRM design into a centralized, reusable, independent master design template that controls the visual presentation of the entire application while maintaining complete separation from its functionality, modules, information, and infrastructure.

**This is strictly an architectural restructuring project. It is NOT a redesign project.**

**1. Absolute Design Lock — Non-Negotiable**

My current approved CRM design is considered the final, authoritative, locked master design.

Under no circumstances are you permitted to alter, modify, reinterpret, improve, simplify, replace, or redesign any aspect of the existing approved design.

Preserve with pixel-perfect accuracy:

- Colours and colour combinations.
- Typography, font sizes, and font weights.
- Letter spacing and line heights.
- Padding, margins, and spacing.
- The established 8-pixel design system.
- Card dimensions and positioning.
- Component proportions.
- Backgrounds and gradients.
- Opacity levels and visual hierarchy.
- Borders and corner radiuses.
- Shadows, depth, and elevation.
- Icons and logos.
- Buttons and interactive states.
- Navigation bars and sidebars.
- Liquid glass effects.
- Animations, transitions, and easing.
- Graphs, charts, and progress indicators.
- Light and dark modes.
- Desktop, tablet, and mobile layouts.
- Responsive behaviour and breakpoints.
- Every existing approved visual detail.

Even the smallest visual modification is prohibited without my explicit approval.

Do not make changes based on your own interpretation of better design, usability, modern design trends, or coding convenience.

**You are authorized to restructure the underlying code, not the approved visual experience.**

**2. Create a Protected Master Design Template**

Extract the existing approved design directly from the current CRM source code rather than recreating it from screenshots or memory.

Establish this exact design as the permanent master template and single source of truth for the entire application.

The master template must:

- Be independently maintainable.
- Be reusable across all existing and future modules.
- Maintain the exact approved visual appearance.
- Be version-controlled.
- Be protected against unauthorized modifications.
- Remain independent of client information and business logic.

Do not modify the original approved design files without authorization. Create a protected baseline and perform restructuring within an isolated development branch.

**3. Separate Design From Functionality**

Organize the application into five independent architectural layers:

**Presentation layer:** The locked master design template, themes, visual styling, and layout rules.

**Component layer:** Reusable interface components that inherit the master design.

**Module layer:** Individual CRM features and their functionality.

**Data layer:** Client information, records, database structures, and application data.

**Service layer:** Authentication, synchronization, storage, security, and API integrations.

Each layer must remain independently maintainable without unnecessarily affecting the other layers.

The master design template must not store client information, database records, authentication credentials, or business logic.

**4. Global Template Inheritance**

Every existing and future module must connect to and inherit the centralized master design template.

This includes:

- Home dashboard
- Coach portal
- Client portal
- Individual client profiles
- Calendar
- Training programs
- Exercise library
- Nutrition
- Progress tracking
- Client onboarding
- Weekly check-ins
- Notes
- Resources
- Attachments
- Settings
- Forms
- Notifications
- All future modules

Each module must provide its own information and functionality while receiving its visual presentation from the master template.

No individual module may introduce an unauthorized design system, styling variation, or visual override.

**5. Centralized Component Library**

Extract the existing approved components into a centralized, reusable component library.

Include all existing:

- Cards
- Buttons
- Navigation elements
- Input fields
- Dropdown menus
- Modal windows
- Headers
- Charts and graphs
- Progress indicators
- Tables
- Upload components
- Search fields
- Notifications
- Loading states
- Empty states

All extracted components must remain visually and functionally identical to their approved originals.

Do not redesign components during extraction.

**6. Preserve Existing Layout Architecture**

Maintain the exact approved structural appearance of the CRM.

Preserve independent cards, existing alignments, spacing, component positioning, and visual relationships.

Do not introduce:

- Additional visible parent containers.
- Boxes within boxes.
- Unnecessary decorative wrappers.
- Additional borders.
- Unapproved background layers.
- Unapproved spacing or padding.
- New visual elements.
- Changes to navigation positioning.

Invisible structural containers may be introduced only when technically necessary and when they produce absolutely no unintended visual or functional differences.

**7. Global Design Variables**

Extract all existing visual properties into centralized design tokens and theme variables.

Include:

- Primary, secondary, and accent colours.
- Background and surface colours.
- Typography.
- Spacing and padding.
- Border radiuses.
- Shadows and elevation.
- Opacity hierarchy.
- Animation timing.
- Responsive breakpoints.
- Light and dark mode properties.

All extracted values must match the existing approved design exactly.

Do not round, normalize, optimize, or substitute existing values.

If the current design contains inconsistencies, document them separately. Do not correct them without my approval.

**8. Interchangeable Design Architecture**

Structure the CRM so that future approved design templates can be introduced without rebuilding the application’s functionality.

The architecture should support:

- Independent design templates.
- Theme switching.
- Design versioning.
- Isolated design experimentation.
- Global branding updates.
- Preview environments.
- Design rollback.
- Future approved design upgrades.

However, the current approved master template must remain locked and unchanged.

Any future design experimentation must occur in a separate template or development environment.

Never overwrite the original master template.

**9. Protect Existing Infrastructure and Data**

Preserve the existing GitHub, Cloudflare, Firebase, and Cloudinary infrastructure.

Do not delete, overwrite, reset, or unnecessarily migrate existing information.

Protect and preserve:

- Existing client records.
- Authentication and login sessions.
- Coach and client permissions.
- Database structures.
- Uploaded images.
- Client attachments.
- Real-time synchronization.
- Calendar information.
- Training history.
- Progress records.
- Existing API integrations.
- Security rules.
- Access restrictions.
- Client privacy.
- All existing functionality.

Changing or extracting the design template must not affect any existing data or operational functionality.

**10. Global Branding and Navigation**

Preserve all currently approved logos, brand assets, and navigation elements exactly as they appear.

Maintain existing logo placement, dimensions, proportions, and responsive behaviour.

Ensure that logos retain or receive the approved functionality of returning users to their authorized home dashboard. If this behaviour is not already implemented, identify it as a separate functional change requiring approval.

Do not modify branding assets or navigation aesthetics.

**11. Pixel-Perfect Visual Regression Testing**

Before beginning the restructuring, capture a complete visual baseline of the current approved CRM.

Include every existing module across:

- Desktop light mode.
- Desktop dark mode.
- Tablet light mode.
- Tablet dark mode.
- Mobile light mode.
- Mobile dark mode.

After restructuring, conduct automated screenshot comparisons and manual visual inspection using identical viewport sizes, browser settings, application states, and representative test data.

Compare:

- Element positioning.
- Dimensions and proportions.
- Colours.
- Typography.
- Padding and spacing.
- Shadows and borders.
- Opacity.
- Responsive behaviour.
- Animations and interactions.
- Overall visual appearance.

Target zero unintended visual differences.

Any detected difference must be investigated and resolved before approval. Rendering differences outside the application’s control must be documented.

Do not consider the restructuring successful if it introduces an unauthorized visual change.

**12. Permanent Design Protection Protocol**

Establish permanent safeguards to prevent future development from accidentally modifying the approved design.

Implement:

- A protected master design baseline.
- Version-controlled design files.
- Centralized design tokens.
- Reusable component definitions.
- Visual regression testing.
- Design dependency documentation.
- Protection against unauthorized styling overrides.
- Isolated development environments.
- Design rollback capabilities.
- Mandatory approval requirements for master design modifications.

All future developers, AI agents, and coding assistants must follow this protocol.

No new feature, module, bug fix, infrastructure upgrade, or technical improvement grants permission to modify the approved design.

If a technical requirement conflicts with the locked design, stop and explain the conflict before proceeding.

**13. Future Module Development Rules**

Every newly developed module must:

1. Inherit the master design template.
2. Use the centralized component library.
3. Reference existing design variables.
4. Follow the approved 8-pixel spacing system.
5. Support existing light and dark modes.
6. Maintain responsive behaviour.
7. Preserve visual consistency.
8. Remain independent of the presentation layer.
9. Respect existing security and permission structures.
10. Avoid modifying the master design template.

New functionality must adapt to the existing design system, not the other way around.

**14. Mandatory Approval Process**

Before implementing any changes:

1. Audit the existing CRM source code.
2. Identify the exact approved design baseline.
3. Create a version-controlled backup.
4. Establish an isolated development branch.
5. Map all existing modules and dependencies.
6. Propose the centralized template architecture.
7. Explain how each module will inherit the template.
8. Identify potential risks and conflicts.
9. Present the proposed implementation plan.
10. Obtain my explicit approval before restructuring.

Following approved restructuring:

1. Perform visual regression testing.
2. Perform functionality testing.
3. Verify database and synchronization integrity.
4. Verify authentication and security.
5. Provide an interactive desktop, tablet, and mobile preview.
6. Provide before-and-after visual comparisons in light and dark modes.
7. Demonstrate that the original design has been preserved.
8. Obtain my final approval before merging or deploying to production.

**15. Definition of Success**

The project is successful only when:

- The CRM looks exactly the same.
- The CRM functions exactly the same.
- All existing information remains intact.
- All integrations remain operational.
- All modules inherit one centralized design template.
- The visual design is independently maintainable.
- Future design templates can be introduced without affecting existing data or functionality.
- The original approved design remains permanently protected.

**Final Directive**

Do not redesign my CRM.

Do not improve my design.

Do not reinterpret my design.

Do not modify any approved visual element.

Do not change existing functionality or information.

Your sole responsibility is to extract, centralize, protect, and modularize the exact design that already exists.

**Change the architecture behind the design, not the design itself.**

**One locked master design. One source of truth. All modules connected. All information protected. Zero unauthorized visual changes.**

Treat these instructions as permanent, non-negotiable development requirements for all future iCare Fitness CRM development.