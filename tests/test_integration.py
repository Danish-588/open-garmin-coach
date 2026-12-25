from unittest.mock import patch

import pytest

from garmin_workouts_mcp.main import _prompt_mfa, interactive_login, login, main, mcp


class TestMCPIntegration:
    """Integration tests for MCP tool registration and execution."""

    @pytest.mark.asyncio
    async def test_mcp_tools_registered(self):
        """Test that all expected tools are registered with the MCP server."""
        # Get the list of registered tools
        tools = await mcp.list_tools()

        # Expected tool names
        expected_tools = {
            "list_workouts",
            "get_workout",
            "get_activity",
            "list_activities",
            "get_activity_weather",
            "get_calendar",
            "schedule_workout",
            "unschedule_workout",
            "delete_workout",
            "upload_workout",
            "update_workout",
            "calculate_training_zones",
            "calculate_race_strategy",
            "get_athlete_profile",
            "get_training_readiness",
            "get_personal_records",
            "generate_training_block",
            "export_block_to_ics",
            "check_calendar_conflicts",
            "bulk_upload_and_schedule_workouts",
            "generate_workout_data_prompt",
            "get_preferences",
            "set_preferences",
        }

        # FastMCP 4.x returns tools as a list of FunctionTool objects
        assert isinstance(tools, list)
        registered_tool_names = {tool.name for tool in tools}

        # Assert exact match of tools (no missing, no unexpected)
        missing_tools = expected_tools - registered_tool_names
        unexpected_tools = registered_tool_names - expected_tools

        assert not missing_tools, f"Missing tools: {missing_tools}"
        assert not unexpected_tools, f"Unexpected tools: {unexpected_tools}"
        assert expected_tools == registered_tool_names, f"Tool sets don't match. Expected: {expected_tools}, Found: {registered_tool_names}"

    def test_mcp_server_name(self):
        """Test that the MCP server has the correct name."""
        assert mcp.name == "GarminConnectWorkoutsServer"

    @patch('garmin_workouts_mcp.main.garth.resume')
    @patch('garmin_workouts_mcp.main.garth.save')
    @patch('garmin_workouts_mcp.main.garth.login')
    @patch.dict('os.environ', {}, clear=True)
    def test_login_integration_success(self, mock_garth_login, mock_save, mock_resume):
        """Test successful login flow when resume works."""
        # Arrange
        mock_resume.return_value = None

        # Act
        login()

        # Assert
        mock_resume.assert_called_once_with("~/.garth")
        mock_garth_login.assert_not_called()
        mock_save.assert_not_called()

    @patch('garmin_workouts_mcp.main.garth.resume')
    @patch('garmin_workouts_mcp.main.garth.save')
    @patch('garmin_workouts_mcp.main.garth.login')
    @patch.dict('os.environ', {"GARMIN_EMAIL": "test@example.com", "GARMIN_PASSWORD": "password123"}, clear=True)
    def test_login_integration_new_login(self, mock_garth_login, mock_save, mock_resume):
        """Test login flow when resume fails and new login is required via environment variables."""
        # Arrange
        mock_resume.side_effect = Exception("No saved credentials")
        mock_garth_login.return_value = None

        # Act
        login()

        # Assert
        mock_resume.assert_called_once_with("~/.garth")
        mock_garth_login.assert_called_once_with("test@example.com", "password123")
        mock_save.assert_called_once_with("~/.garth")

    @patch('garmin_workouts_mcp.main.garth.resume')
    @patch('garmin_workouts_mcp.main.garth.save')
    @patch('garmin_workouts_mcp.main.garth.login')
    @patch.dict('os.environ', {"GARMIN_EMAIL": "test@example.com", "GARMIN_PASSWORD": "password123"}, clear=True)
    @patch('garmin_workouts_mcp.main.sys.exit')
    @patch('garmin_workouts_mcp.main.logger')
    def test_login_integration_login_failure(self, mock_logger, mock_exit, mock_garth_login, mock_save, mock_resume):
        """Test login flow when garth.login fails."""
        # Arrange
        mock_resume.side_effect = Exception("No saved credentials")
        mock_garth_login.side_effect = Exception("Invalid credentials")

        # Act
        login()

        # Assert
        mock_resume.assert_called_once_with("~/.garth")
        mock_garth_login.assert_called_once_with("test@example.com", "password123")
        mock_logger.error.assert_called_once()
        mock_exit.assert_called_once_with(1)
        mock_save.assert_not_called()

    @patch('garmin_workouts_mcp.main.garth.resume')
    @patch.dict('os.environ', {}, clear=True)
    def test_login_integration_no_credentials_raises_error(self, mock_resume):
        """Test login flow when no credentials are provided via env vars."""
        # Arrange
        mock_resume.side_effect = Exception("No saved credentials")

        # Act & Assert
        with pytest.raises(ValueError, match=r"Garmin email and password must be provided via environment variables \(GARMIN_EMAIL, GARMIN_PASSWORD\)."):
            login()

        mock_resume.assert_called_once_with("~/.garth")


class TestInteractiveLoginCLI:
    """Tests for the interactive login CLI subcommand."""

    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.garth.login")
    @patch("garmin_workouts_mcp.main.getpass.getpass", return_value="secret-pass")
    @patch("builtins.input", return_value="  runner@example.com  ")
    @patch.dict("os.environ", {}, clear=True)
    def test_interactive_login_default_garth_home(
        self, mock_input, mock_getpass, mock_garth_login, mock_save, capsys
    ):
        """Test interactive login saves tokens to ~/.garth by default and passes prompt_mfa."""
        interactive_login()

        mock_input.assert_called_once_with("Garmin Connect email: ")
        mock_getpass.assert_called_once_with("Garmin Connect password: ")
        mock_garth_login.assert_called_once_with(
            "runner@example.com", "secret-pass", prompt_mfa=_prompt_mfa
        )
        mock_save.assert_called_once_with("~/.garth")
        captured = capsys.readouterr()
        assert "~/.garth" in captured.out
        assert "secret-pass" not in captured.out

    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.garth.login")
    @patch("garmin_workouts_mcp.main.getpass.getpass", return_value="secret-pass")
    @patch("builtins.input", side_effect=["runner@example.com", "  123456  "])
    @patch.dict("os.environ", {"GARTH_HOME": "/tmp/custom-garth"}, clear=True)
    def test_interactive_login_respects_garth_home_and_mfa_prompt(
        self, mock_input, mock_getpass, mock_garth_login, mock_save
    ):
        """Test GARTH_HOME env var and MFA callback invocation."""
        captured_mfa = {}

        def fake_login(email, password, prompt_mfa=None):
            captured_mfa["code"] = prompt_mfa()

        mock_garth_login.side_effect = fake_login

        interactive_login()

        assert captured_mfa["code"] == "123456"
        mock_save.assert_called_once_with("/tmp/custom-garth")

    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.garth.login", side_effect=Exception("Bad creds"))
    @patch("garmin_workouts_mcp.main.getpass.getpass", return_value="wrong-pass")
    @patch("builtins.input", return_value="runner@example.com")
    @patch("garmin_workouts_mcp.main.sys.exit")
    @patch("garmin_workouts_mcp.main.logger")
    def test_interactive_login_failure_does_not_save(
        self, mock_logger, mock_exit, mock_input, mock_getpass, mock_garth_login, mock_save
    ):
        """Test failed interactive login exits without calling garth.save."""
        interactive_login()

        mock_logger.error.assert_called_once()
        mock_exit.assert_called_once_with(1)
        mock_save.assert_not_called()

    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.garth.login")
    @patch("garmin_workouts_mcp.main.getpass.getpass", return_value="")
    @patch("builtins.input", return_value="runner@example.com")
    @patch("garmin_workouts_mcp.main.sys.exit")
    @patch("garmin_workouts_mcp.main.logger")
    def test_interactive_login_empty_password_exits(
        self, mock_logger, mock_exit, mock_input, mock_getpass, mock_garth_login, mock_save
    ):
        """Test empty password exits without calling garth.login or garth.save."""
        interactive_login()

        mock_garth_login.assert_not_called()
        mock_save.assert_not_called()
        mock_exit.assert_called_once_with(1)

    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.garth.login")
    @patch("builtins.input", side_effect=KeyboardInterrupt)
    @patch("garmin_workouts_mcp.main.sys.exit")
    def test_interactive_login_keyboard_interrupt_exits_cleanly(
        self, mock_exit, mock_input, mock_garth_login, mock_save
    ):
        """Test Ctrl+C during prompt exits cleanly without saving."""
        interactive_login()

        mock_garth_login.assert_not_called()
        mock_save.assert_not_called()
        mock_exit.assert_called_once_with(1)

    @patch("garmin_workouts_mcp.main.garth.client.dumps", return_value="base64-serialized-token")
    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.garth.login")
    @patch("garmin_workouts_mcp.main.getpass.getpass", return_value="secret-pass")
    @patch("builtins.input", return_value="runner@example.com")
    @patch.dict("os.environ", {}, clear=True)
    def test_interactive_login_export_token_prints_dumps(
        self, mock_input, mock_getpass, mock_garth_login, mock_save, mock_dumps, capsys
    ):
        """Test --export-token prints garth.client.dumps() with a security reminder."""
        interactive_login(export_token=True)

        mock_save.assert_called_once_with("~/.garth")
        mock_dumps.assert_called_once_with()
        captured = capsys.readouterr()
        assert "base64-serialized-token" in captured.out
        assert "never commit" in captured.out.lower()

    @patch("garmin_workouts_mcp.main.garth.client.dumps")
    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.garth.login", side_effect=Exception("Bad creds"))
    @patch("garmin_workouts_mcp.main.getpass.getpass", return_value="wrong-pass")
    @patch("builtins.input", return_value="runner@example.com")
    @patch("garmin_workouts_mcp.main.sys.exit")
    @patch("garmin_workouts_mcp.main.logger")
    def test_interactive_login_export_token_failure_does_not_dump(
        self,
        mock_logger,
        mock_exit,
        mock_input,
        mock_getpass,
        mock_garth_login,
        mock_save,
        mock_dumps,
    ):
        """Test failed interactive login with --export-token does not save or dump."""
        interactive_login(export_token=True)

        mock_save.assert_not_called()
        mock_dumps.assert_not_called()
        mock_exit.assert_called_once_with(1)

    @patch("garmin_workouts_mcp.main.mcp.run")
    @patch("garmin_workouts_mcp.main.login")
    @patch("garmin_workouts_mcp.main.interactive_login")
    def test_main_routes_login_subcommand(self, mock_interactive, mock_login, mock_run):
        """Test `garmin-workouts-mcp login --garth-home --export-token` routes flags properly."""
        main(["login", "--garth-home", "/custom/path", "--export-token"])

        mock_interactive.assert_called_once_with(
            garth_home="/custom/path", export_token=True
        )
        mock_login.assert_not_called()
        mock_run.assert_not_called()

    @patch("garmin_workouts_mcp.main.mcp.run")
    @patch("garmin_workouts_mcp.main.login")
    @patch("garmin_workouts_mcp.main.interactive_login")
    def test_main_default_starts_mcp_server(self, mock_interactive, mock_login, mock_run):
        """Test invoking `garmin-workouts-mcp` with no subcommand starts the MCP server."""
        main([])

        mock_interactive.assert_not_called()
        mock_login.assert_called_once_with()
        mock_run.assert_called_once_with()

    @patch("garmin_workouts_mcp.main.garth.client.loads")
    @patch("garmin_workouts_mcp.main.garth.resume")
    @patch("garmin_workouts_mcp.main.garth.login")
    @patch("garmin_workouts_mcp.main.garth.save")
    @patch.dict("os.environ", {"GARTH_TOKEN": "serialized-token-value"}, clear=True)
    def test_login_with_garth_token_skips_resume_and_credentials(
        self, mock_save, mock_garth_login, mock_resume, mock_loads
    ):
        """Test login() loads GARTH_TOKEN directly without touching ~/.garth or env credentials."""
        login()

        mock_loads.assert_called_once_with("serialized-token-value")
        mock_resume.assert_not_called()
        mock_garth_login.assert_not_called()
        mock_save.assert_not_called()

    @patch("garmin_workouts_mcp.main.garth.client.loads", side_effect=ValueError("Invalid base64"))
    @patch("garmin_workouts_mcp.main.garth.resume")
    @patch("garmin_workouts_mcp.main.garth.login")
    @patch("garmin_workouts_mcp.main.garth.save")
    @patch("garmin_workouts_mcp.main.sys.exit")
    @patch("garmin_workouts_mcp.main.logger")
    @patch.dict("os.environ", {"GARTH_TOKEN": "corrupt-token"}, clear=True)
    def test_login_with_invalid_garth_token_exits_without_fallback(
        self, mock_logger, mock_exit, mock_save, mock_garth_login, mock_resume, mock_loads
    ):
        """Test malformed GARTH_TOKEN logs an error and exits without falling through."""
        login()

        mock_loads.assert_called_once_with("corrupt-token")
        mock_logger.error.assert_called_once()
        mock_exit.assert_called_once_with(1)
        mock_resume.assert_not_called()
        mock_garth_login.assert_not_called()
        mock_save.assert_not_called()

