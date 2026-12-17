Feature: A branding switch does not throw away a post being written
  As somebody writing a post
  I want a branding switch by an admin to wait until my post is saved or discarded
  So that what I have written is not lost (#10354)

  # The policy cache survives the database wipe between scenarios: the composition is set at the
  # start and reset at the end rather than assumed.
  Background:
    Given the following "users" are in the database:
      | slug  | email             | password | id    | name  | role  | termsAndConditionsAgreedVersion |
      | admin | admin@example.org | 1234     | admin | Admin | admin | 0.0.4                           |
      | alice | alice@example.org | 1234     | alice | Alice | user  | 0.0.4                           |
    And the branding composition is ""
    And I am logged in as "alice"
    And I navigate to page "/post/create/article"
    And I start writing a post titled "Written before the switch"

  Scenario: The new branding is applied once the post is saved
    When an admin sets the branding composition to "{\"theme\":\"@default\"}"
    Then I see a toaster with "The platform has a new design. It will be applied as soon as you have no unsaved changes left."
    And the reload is held back
    And the title input still contains "Written before the switch"
    When I choose the following text as content:
      """
      Nothing of this is lost to the new branding.
      """
    And I click on "save button"
    Then I am on page "/post/.*/written-before-the-switch"
    And the page is reloaded with the branding composition "{\"theme\":\"@default\"}"
    And the branding composition is ""

  Scenario: The new branding is applied once the post is discarded
    When an admin sets the branding composition to "{\"theme\":\"@default\"}"
    Then the reload is held back
    When I go to the start page within the app
    And I confirm the action in the modal
    Then the page is reloaded with the branding composition "{\"theme\":\"@default\"}"
    And the branding composition is ""
